"""The human part: a to-do page of documents the crawler could not get, and an inbox folder
whose files are ingested as if they had been downloaded.

Inbox layout:  <data>/inbox/<EXCHANGE>/<company id>/<source_type>/<YYYY-MM-DD>_<anything>.<pdf|html|txt>
The to-do page shows, per item, the link to open and the exact folder to save the file into.
"""
from __future__ import annotations

import csv
import hashlib
import html
import re
from datetime import date
from pathlib import Path

from . import SOURCE_TYPES, db


def inbox_dir(data: Path, exchange: str, company_id: int, source_type: str) -> Path:
    return data / "inbox" / exchange / str(company_id) / source_type


def write_todo(con, data: Path) -> tuple[Path, Path]:
    rows = con.execute("""SELECT t.id, c.id AS cid, c.exchange, c.name, c.website, c.ir_url, t.url, t.reason,
                                 d.source_type, d.title
                          FROM todo t JOIN companies c ON c.id = t.company_id
                          LEFT JOIN documents d ON d.url = t.url AND d.company_id = t.company_id
                          WHERE t.done = 0 ORDER BY c.exchange, c.rank, c.name""").fetchall()
    out_csv, out_html = data / "todo.csv", data / "todo.html"
    with open(out_csv, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["todo_id", "exchange", "company", "source_type", "title", "url", "reason", "save_into"])
        for r in rows:
            w.writerow([r["id"], r["exchange"], r["name"], r["source_type"], r["title"], r["url"], r["reason"],
                        inbox_dir(data, r["exchange"], r["cid"], r["source_type"] or "<source_type>")])
    items = "\n".join(
        f"<tr><td>{html.escape(r['exchange'])}</td><td>{html.escape(r['name'])}</td>"
        f"<td>{html.escape(r['source_type'] or 'find documents')}</td>"
        f"<td><a href=\"{html.escape(r['url'] or r['ir_url'] or r['website'] or '')}\" target=_blank>"
        f"{html.escape((r['title'] or r['url'] or r['website'] or '')[:90])}</a></td>"
        f"<td>{html.escape(r['reason'] or '')}</td>"
        f"<td><code>{html.escape(str(inbox_dir(data, r['exchange'], r['cid'], r['source_type'] or '<source_type>')))}</code></td></tr>"
        for r in rows)
    out_html.write_text(f"""<!doctype html><meta charset=utf-8><title>aidisc manual to-do</title>
<style>body{{font:14px system-ui;margin:2em}}td,th{{border-bottom:1px solid #ddd;padding:4px 8px;text-align:left}}
code{{font-size:12px}}</style>
<h1>Documents to fetch by hand ({len(rows)})</h1>
<p>Open each link, save the file into the folder shown, named <code>YYYY-MM-DD_t&lt;todo id&gt;_name.pdf</code> with the
publication date (the to-do id is the first column of todo.csv), then run <code>aidisc ingest-inbox</code>. Source types: {', '.join(SOURCE_TYPES)}.</p>
<table><tr><th>Exchange</th><th>Company</th><th>Source</th><th>Link</th><th>Why</th><th>Save into</th></tr>
{items}</table>""", encoding="utf-8")
    return out_csv, out_html


def ingest_inbox(con, data: Path) -> int:
    n = 0
    for f in sorted((data / "inbox").glob("*/*/*/*")):
        if not f.is_file():
            continue
        exchange, cid, source_type = f.parts[-4], f.parts[-3], f.parts[-2]
        if source_type not in SOURCE_TYPES or not cid.isdigit():
            continue
        m = re.match(r"(\d{4}-\d{2}-\d{2})", f.name)
        d = date.fromisoformat(m[1]) if m else None
        doc_id = f"INBOX:{exchange}:{hashlib.sha1(f.read_bytes()).hexdigest()[:16]}"
        if db.add_document(con, doc_id=doc_id, company_id=int(cid), source_type=source_type, url=f.resolve().as_uri(),
                           title=f.stem, date=d.isoformat() if d else None, date_source="inbox" if d else None):
            n += 1
        t = re.search(r"_t(\d+)_", f.name)   # file named after its to-do id closes it
        if t:
            con.execute("UPDATE todo SET done = 1 WHERE id = ?", (int(t[1]),))
            con.execute("""UPDATE documents SET status = 'replaced_by_inbox' WHERE status IN ('blocked','no_text')
                           AND url = (SELECT url FROM todo WHERE id = ?)""", (int(t[1]),))
    con.commit()
    return n
