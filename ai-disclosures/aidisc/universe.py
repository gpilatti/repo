"""Build the list of the largest N domestic companies per exchange.

Ranking: official index constituent lists (e.g. Nifty 50, then Nifty 500) first, then Wikidata
index membership (P361), then the exchange's rank_by: Wikipedia fame (sitelinks), revenue (P2139)
or, for Taiwan, paid-in capital from TWSE open data. Domestic = ISIN prefix in the exchange's list
(falls back to headquarters country when Wikidata has no ISIN).
"""
from __future__ import annotations

import csv
import io
import logging
from collections import defaultdict

import yaml

from . import CONFIG_DIR, db
from .http import Fetcher

log = logging.getLogger(__name__)
SPARQL = "https://query.wikidata.org/sparql"
_ISO_COUNTRY = {"FR": "France", "NL": "Netherlands", "BE": "Belgium", "PT": "Portugal", "IE": "Ireland",
                "NO": "Norway", "IT": "Italy"}


def exchanges(path=None) -> dict[str, dict]:
    return {e["code"]: e for e in yaml.safe_load(open(path or CONFIG_DIR / "exchanges.yaml"))["exchanges"]}


def _sparql(f: Fetcher, q: str) -> list[dict]:
    data = f.get_json(SPARQL, params={"query": q, "format": "json"})
    return [{k: v["value"] for k, v in row.items()} for row in data["results"]["bindings"]]


def _qids(f: Fetcher, labels: list[str], kind: str) -> list[str]:
    values = " ".join(f'"{l}"@en' for l in labels)
    q = f"""SELECT DISTINCT ?x WHERE {{ VALUES ?l {{ {values} }} ?x rdfs:label ?l .
            ?x wdt:P31/wdt:P279* wd:{kind} . }}"""
    return [r["x"].rsplit("/", 1)[1] for r in _sparql(f, q)]


def _wikidata_companies(f: Fetcher, ex_qids: list[str]) -> dict[str, dict]:
    q = f"""SELECT ?c ?cLabel ?ticker ?isin ?lei ?cik ?web ?links ?rev ?cc WHERE {{
      VALUES ?ex {{ {' '.join('wd:' + x for x in ex_qids)} }}
      ?c p:P414 ?st . ?st ps:P414 ?ex .
      FILTER NOT EXISTS {{ ?st pq:P582 ?ended }}
      OPTIONAL {{ ?st pq:P249 ?ticker }}
      OPTIONAL {{ ?c wdt:P946 ?isin }} OPTIONAL {{ ?c wdt:P1278 ?lei }} OPTIONAL {{ ?c wdt:P5531 ?cik }}
      OPTIONAL {{ ?c wdt:P856 ?web }} OPTIONAL {{ ?c wikibase:sitelinks ?links }}
      OPTIONAL {{ ?c wdt:P2139 ?rev }} OPTIONAL {{ ?c wdt:P17/wdt:P297 ?cc }}
      SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,mul". }} }}"""
    out: dict[str, dict] = defaultdict(lambda: {"isins": set(), "rev": 0.0})
    for r in _sparql(f, q):
        c = out[r["c"].rsplit("/", 1)[1]]
        c["name"] = r.get("cLabel")
        for k in ("ticker", "lei", "cik", "web", "cc"):
            c.setdefault(k, r.get(k))
        if r.get("isin"):
            c["isins"].add(r["isin"])
        c["links"] = int(r.get("links") or 0)
        try:
            c["rev"] = max(c["rev"], float(r.get("rev") or 0))
        except ValueError:
            pass
    return out


def _index_members(f: Fetcher, labels: list[str]) -> list[set[str]]:
    sets = []
    for label in labels:
        qids = _qids(f, [label], "Q223371")   # stock market index
        if not qids:
            log.warning("index %r not found on Wikidata", label)
            sets.append(set())
            continue
        q = f"SELECT ?c WHERE {{ ?c wdt:P361 wd:{qids[0]} }}"
        sets.append({r["c"].rsplit("/", 1)[1] for r in _sparql(f, q)})
    return sets


def _index_csv(f: Fetcher, urls: list[str]) -> list[set[str]]:
    """ISINs (and symbols) per official constituent file."""
    sets = []
    for url in urls:
        try:
            rows = csv.DictReader(io.StringIO(f.get(url).content.decode("utf-8-sig")))
            sets.append({v.strip() for r in rows for k, v in r.items() if k and ("ISIN" in k or k == "Symbol") and v})
        except Exception as e:
            log.warning("index list %s unavailable: %s", url, e)
            sets.append(set())
    return sets


def _twse_paid_in(f: Fetcher) -> dict[str, float]:
    try:
        rows = f.get_json("https://openapi.twse.com.tw/v1/opendata/t187ap03_L")
        return {r["公司代號"]: float(r.get("實收資本額") or 0) for r in rows}
    except Exception as e:
        log.warning("TWSE open data unavailable (%s); ranking by Wikipedia fame", e)
        return {}


def yahoo_ticker(ex: dict, ticker: str | None, isin: str | None) -> str | None:
    if not ticker:
        return None
    t = ticker.strip().upper()
    suffix = ex["yahoo_suffix"]
    if isinstance(suffix, dict):
        suffix = suffix.get((isin or "")[:2], "")
    if ex["code"] == "HKEX" and t.isdigit():
        t = t.zfill(4)
    if ex["code"] in ("NYSE", "NASDAQ"):
        t = t.replace(".", "-")
    return t + suffix


def build(con, f: Fetcher, codes: list[str], top: int = 50) -> int:
    exs, n = exchanges(), 0
    for code in codes:
        ex = exs[code]
        try:
            ex_qids = _qids(f, ex["wikidata_labels"], "Q11691")   # stock exchange
            comps = _wikidata_companies(f, ex_qids) if ex_qids else {}
        except Exception as e:
            log.error("%s: Wikidata unavailable (%s); load companies with --from-csv", code, e)
            continue
        if not comps:
            log.error("%s: exchange not found on Wikidata; load companies with --from-csv", code)
            continue
        csv_sets = _index_csv(f, ex.get("index_csv", []))
        wd_sets = _index_members(f, ex.get("indices", []))
        paid_in = _twse_paid_in(f) if ex["rank_by"] == "paid_in_capital" else {}
        prefixes = tuple(ex["isin_prefixes"])

        rows = []
        for qid, c in comps.items():
            isin = next((i for i in sorted(c["isins"]) if i.startswith(prefixes)), None)
            if not isin and (c["isins"] or (c.get("cc") or "") not in prefixes):
                continue   # foreign company (by ISIN, else by headquarters country)
            ids = c["isins"] | {c.get("ticker") or ""}
            tier = next((i for i, s in enumerate(csv_sets) if ids & s), None)
            basis = f"index_csv:{tier}" if tier is not None else None
            if tier is None:
                tier = next((len(csv_sets) + i for i, s in enumerate(wd_sets) if qid in s), None)
                basis = f"index:{ex['indices'][tier - len(csv_sets)]}" if tier is not None else None
            metric = {"revenue": c["rev"], "paid_in_capital": paid_in.get(c.get("ticker") or "", 0)}.get(
                ex["rank_by"], 0) or 0
            rows.append(((tier if tier is not None else 99, -metric, -c["links"]), qid, c, isin,
                         basis or ex["rank_by"]))
        rows.sort(key=lambda r: r[0])
        for rank, (_, qid, c, isin, basis) in enumerate(rows[:top], 1):
            db.upsert_company(con, exchange=code, name=c["name"],
                              country=ex["country"] or _ISO_COUNTRY.get((isin or c.get("cc") or "")[:2]),
                              ticker=c.get("ticker"), yahoo_ticker=yahoo_ticker(ex, c.get("ticker"), isin),
                              isin=isin, lei=c.get("lei"), cik=c.get("cik"), wikidata=qid, website=c.get("web"),
                              rank=rank, rank_basis=basis)
            n += 1
        con.commit()
        log.info("%s: %d companies (of %d listed on Wikidata)", code, min(top, len(rows)), len(comps))
    return n


def load_csv(con, path: str) -> int:
    """Add or correct companies by hand. Columns: exchange,name and any of the companies table's columns."""
    exs = exchanges()
    n = 0
    for r in csv.DictReader(open(path, encoding="utf-8-sig")):
        r = {k: (v or None) for k, v in r.items()}
        ex = exs[r["exchange"]]
        r.setdefault("country", ex["country"])
        if not r.get("yahoo_ticker"):
            r["yahoo_ticker"] = yahoo_ticker(ex, r.get("ticker"), r.get("isin"))
        db.upsert_company(con, **r)
        n += 1
    con.commit()
    return n
