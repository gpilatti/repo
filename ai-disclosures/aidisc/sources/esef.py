"""ESEF/UKSEF annual financial reports from filings.xbrl.org, looked up by LEI.

Date caveat: the index gives the date the filing was added to filings.xbrl.org, usually days
after publication. Stored with date_source 'xbrl_added' so it can be told apart.
"""
from __future__ import annotations

from datetime import date

from . import Candidate

BASE = "https://filings.xbrl.org"


def discover(fetcher, lei: str, exchange: str, start: date, end: date):
    data = fetcher.get_json(f"{BASE}/api/entities/{lei}/filings", params={"page[size]": 100})
    for f in data.get("data", []):
        a = f.get("attributes", {})
        added = (a.get("date_added") or "")[:10]
        if not added or not a.get("report_url"):
            continue
        d = date.fromisoformat(added)
        if not (start <= d <= end):
            continue
        yield Candidate(f"ESEF:{f.get('id')}:{exchange}", "annual_report", BASE + a["report_url"],
                        f"ESEF annual financial report {a.get('period_end', '')}".strip(), d, "xbrl_added")
