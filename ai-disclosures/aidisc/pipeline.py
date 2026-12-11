"""Stages: discover -> parse -> label -> export. Each stage resumes where it stopped."""
from __future__ import annotations

import logging
from datetime import date, datetime
from pathlib import Path
from urllib.parse import unquote, urlsplit

import pandas as pd

from . import dates, db
from .http import Blocked, Fetcher, NotFound
from .sentiment import Classifier
from .sources import esef, ir_site, sec
from .text import extract, find_mentions, load_matcher
from .universe import exchanges

log = logging.getLogger(__name__)


# ------------------------------------------------------------------ discover
def discover(con, f: Fetcher, codes: list[str], start: date, end: date, ir: bool = True, apis: bool = True) -> int:
    """Find documents. Filing APIs first (SEC for any company with a CIK, ESEF by LEI), then the
    company's own IR site for what the APIs do not cover. Unreachable sites go to the to-do list."""
    exs, n = exchanges(), 0
    q = f"SELECT * FROM companies WHERE exchange IN ({','.join('?' * len(codes))}) ORDER BY exchange, rank"
    for c in con.execute(q, codes).fetchall():
        ex = exs[c["exchange"]]
        found: set[str] = set()
        jobs = []
        if apis and c["cik"]:
            jobs.append(("sec", lambda c=c: sec.discover(f, c["cik"], c["exchange"], start, end)))
        if apis and c["lei"] and ex["filing_api"] == "esef":
            jobs.append(("esef", lambda c=c: esef.discover(f, c["lei"], c["exchange"], start, end)))
        # US companies are fully covered by EDGAR; everyone else also gets the IR site
        if ir and not (ex["filing_api"] == "sec" and c["cik"]):
            jobs.append(("ir", lambda c=c: _ir(con, f, c, start, end)))
        for name, job in jobs:
            try:
                for cand in job():
                    if db.add_document(con, company_id=c["id"], **{**cand.__dict__,
                                                                   "date": cand.date and cand.date.isoformat()}):
                        n += 1
                    found.add(cand.source_type)
            except Blocked as e:
                db.add_todo(con, c["id"], c["ir_url"] or c["website"], f"{name}: {e}")
            except Exception as e:   # one company's broken page must not stop the run
                log.warning("%s %s %s failed: %s", c["exchange"], c["name"], name, e)
                db.add_todo(con, c["id"], c["ir_url"] or c["website"], f"{name} error: {e}"[:300])
        missing = {"annual_report", "earnings_report"} - found
        if missing:
            db.add_todo(con, c["id"], c["ir_url"] or c["website"], f"nothing found for: {', '.join(sorted(missing))}")
        con.commit()
        log.info("%s %s: %s", c["exchange"], c["name"], sorted(found) or "nothing")
    return n


def _ir(con, f, c, start, end):
    ir_url = c["ir_url"]
    if not ir_url and c["website"]:
        ir_url = ir_site.find_ir_url(f, c["website"])
        if ir_url:
            con.execute("UPDATE companies SET ir_url=? WHERE id=?", (ir_url, c["id"]))
    if not ir_url:
        raise Blocked("no investor-relations page found; add ir_url with --from-csv")
    yield from ir_site.discover(f, ir_url, c["exchange"], start, end)


# ------------------------------------------------------------------ parse
def _read(f: Fetcher, url: str):
    if url.startswith("file://"):
        p = Path(unquote(urlsplit(url).path))
        return p.read_bytes(), "", None, "inbox"
    page = f.get(url)
    return page.content, page.content_type, page.last_modified, page.via


def parse(con, f: Fetcher, start: date, end: date, limit: int | None = None) -> dict[str, int]:
    exs, stats = exchanges(), {}
    matcher = load_matcher()
    rows = con.execute("""SELECT d.*, c.exchange FROM documents d JOIN companies c ON c.id = d.company_id
                          WHERE d.status = 'discovered' ORDER BY d.date DESC""" + (f" LIMIT {int(limit)}" if limit else ""))
    for d in rows.fetchall():
        status, upd = _parse_one(con, f, d, start, end, matcher, exs[d["exchange"]])
        upd.update(status=status, parsed_at=datetime.now().isoformat(timespec="seconds"))
        con.execute(f"UPDATE documents SET {', '.join(k + '=?' for k in upd)} WHERE doc_id=?", [*upd.values(), d["doc_id"]])
        con.commit()
        stats[status] = stats.get(status, 0) + 1
    return stats


def _parse_one(con, f, d, start, end, matcher, ex) -> tuple[str, dict]:
    try:
        content, ctype, last_modified, via = _read(f, d["url"])
        text, pdf_created = extract(content, ctype, d["url"])
        if d["doc_id"].startswith("SEC:") and d["source_type"] in ("earnings_report", "relevant_fact"):
            for u in sec.exhibit_urls(f, d["url"]):
                c2, t2, *_ = _read(f, u)
                text += "\n\n" + extract(c2, t2, u)[0]
    except NotFound as e:
        return "not_found", {"error": str(e)}
    except Blocked as e:
        db.add_todo(con, d["company_id"], d["url"], str(e))
        return "blocked", {"error": str(e)}
    except Exception as e:
        log.warning("parse failed %s: %s", d["url"], e)
        return "failed", {"error": f"{type(e).__name__}: {e}"[:500]}

    upd = {"via": via, "text_chars": len(text)}
    pub, src = (date.fromisoformat(d["date"]), d["date_source"]) if d["date"] else (None, None)
    if pub is None:
        lm = last_modified or (f.head_last_modified(d["url"]) if via != "inbox" else None)
        pub, src = dates.choose([("pdf_created", pdf_created), ("last_modified", dates.http_date(lm))], d["title"])
    if pub is None:
        db.add_todo(con, d["company_id"], d["url"], "no publication date found")
        return "no_date", upd
    upd.update(date=pub.isoformat(), date_source=src)
    if not (start <= pub <= end):
        return "out_of_window", upd
    published_at = datetime.fromisoformat(d["published_at"]) if d["published_at"] else None
    upd["event_date"] = dates.event_date(pub, published_at, ex["tz"], ex["close"]).isoformat()
    if len(text.strip()) < 50:
        db.add_todo(con, d["company_id"], d["url"], "no text (scanned PDF or empty page): needs OCR or another copy")
        return "no_text", upd

    mentions = find_mentions(text, matcher)
    con.execute("DELETE FROM mentions WHERE doc_id=?", (d["doc_id"],))
    con.executemany("INSERT INTO mentions (doc_id, sentence_idx, sentence, word, count) VALUES (?,?,?,?,?)",
                    [(d["doc_id"], i, s, w, n) for i, s, cnt in mentions for w, n in cnt.items()])
    upd["n_sentences"] = len(mentions)
    return "parsed", upd


# ------------------------------------------------------------------ label
def label(con, clf: Classifier, skip_generic: bool = False, chunk: int = 300) -> int:
    generic = load_matcher().generic
    done = 0
    while True:
        rows = con.execute("""SELECT doc_id, sentence_idx, sentence, group_concat(word, '|') AS words FROM mentions
                              WHERE sentiment IS NULL GROUP BY doc_id, sentence_idx LIMIT ?""", (chunk,)).fetchall()
        if not rows:
            return done
        todo, results = [], []
        for r in rows:
            if skip_generic and set(r["words"].split("|")) <= generic:
                results.append(("neutral", "skip_generic", r))
            else:
                todo.append(r)
        results += [(lab, src, r) for (lab, src), r in zip(clf.label([r["sentence"] for r in todo]), todo)]
        con.executemany("UPDATE mentions SET sentiment=?, label_source=? WHERE doc_id=? AND sentence_idx=?",
                        [(lab, src, r["doc_id"], r["sentence_idx"]) for lab, src, r in results])
        con.commit()
        done += len(results)
        log.info("labelled %d sentences", done)


# ------------------------------------------------------------------ export
def output(con) -> pd.DataFrame:
    return pd.read_sql_query('SELECT * FROM output ORDER BY "Stock Exchange", "Company", "Date"', con)


def export(con, path: str | Path) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    df = output(con)
    (df.to_parquet if path.suffix == ".parquet" else df.to_csv)(path, index=False)
    return path
