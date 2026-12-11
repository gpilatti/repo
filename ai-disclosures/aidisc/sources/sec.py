"""SEC EDGAR (US issuers and foreign issuers filing 20-F/40-F/6-K). Needs AIDISC_CONTACT (SEC fair-access rule)."""
from __future__ import annotations

import logging
import re
from datetime import date, datetime
from zoneinfo import ZoneInfo

from . import Candidate

log = logging.getLogger(__name__)
ET = ZoneInfo("America/New_York")
ANNUAL = {"10-K", "10-K405", "20-F", "40-F", "ARS"}
SHAREHOLDER = {"DEF 14A", "DEFA14A"}
_SKIP_8K_ITEMS = {"5.07", "9.01", "3.02"}   # vote results, exhibits only, unregistered sales


def classify(form: str, items: str, description: str = "") -> str | None:
    if form in ANNUAL:
        return "annual_report"
    if form in SHAREHOLDER:
        return "annual_shareholders_document"
    if form == "8-K":
        its = {i.strip() for i in (items or "").split(",") if i.strip()}
        if "2.02" in its:
            return "earnings_report"
        return "relevant_fact" if its - _SKIP_8K_ITEMS else None
    if form == "6-K":
        return "earnings_report" if re.search(r"result|earning|quarter|interim", description or "", re.I) else "relevant_fact"
    return None


def _rows(block: dict):
    keys = ["accessionNumber", "filingDate", "acceptanceDateTime", "form", "items", "primaryDocument",
            "primaryDocDescription"]
    cols = [block.get(k, []) for k in keys]
    for vals in zip(*cols):
        yield dict(zip(keys, vals))


def discover(fetcher, cik: str, exchange: str, start: date, end: date):
    cik10 = str(int(cik)).zfill(10)
    sub = fetcher.get_json(f"https://data.sec.gov/submissions/CIK{cik10}.json")
    blocks = [sub["filings"]["recent"]]
    for extra in sub["filings"].get("files", []):
        if extra.get("filingTo", "9999") >= start.isoformat():
            blocks.append(fetcher.get_json(f"https://data.sec.gov/submissions/{extra['name']}"))
    for block in blocks:
        for r in _rows(block):
            d = date.fromisoformat(r["filingDate"])
            if not (start <= d <= end):
                continue
            st = classify(r["form"], r["items"], r["primaryDocDescription"])
            if not st or not r["primaryDocument"]:
                continue
            acc = r["accessionNumber"]
            url = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc.replace('-', '')}/{r['primaryDocument']}"
            published = None
            if r.get("acceptanceDateTime"):
                # EDGAR writes Eastern time with a misleading "Z"
                published = datetime.fromisoformat(r["acceptanceDateTime"][:19]).replace(tzinfo=ET).isoformat()
            yield Candidate(f"SEC:{acc}:{exchange}", st, url, f"{r['form']} {r['primaryDocDescription'] or ''}".strip(),
                            d, "api", published)


def exhibit_urls(fetcher, primary_url: str) -> list[str]:
    """8-K/6-K text lives mostly in exhibits (EX-99: press release, results, transcripts)."""
    folder = primary_url.rsplit("/", 1)[0]
    try:
        items = fetcher.get_json(folder + "/index.json")["directory"]["item"]
    except Exception as e:
        log.info("no filing index for %s: %s", primary_url, e)
        return []
    return [f"{folder}/{it['name']}" for it in items
            if re.search(r"ex-?99", it["name"], re.I) and re.search(r"\.(htm|html|txt|pdf)$", it["name"], re.I)]
