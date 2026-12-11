"""Publication-date detection and the event date (first trading day the market could react)."""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta
from email.utils import parsedate_to_datetime
from zoneinfo import ZoneInfo

_MONTHS = {m: i + 1 for i, m in enumerate(
    "jan feb mar apr may jun jul aug sep oct nov dec".split())}
_MONTHS.update({"sept": 9, "janv": 1, "févr": 2, "fevr": 2, "mars": 3, "avr": 4, "mai": 5, "juin": 6,
                "juil": 7, "août": 8, "aout": 8, "déc": 12, "okt": 10, "dez": 12, "mär": 3, "maart": 3})

_PATTERNS = [
    # 2025-03-14, 2025/3/14, 2025.03.14, 2025年3月14日, 2025년 3월 14일
    (re.compile(r"(?<!\d)(20\d\d)\s*[-/.年년]\s*(\d{1,2})\s*[-/.月월]\s*(\d{1,2})(?!\d)"), "ymd"),
    # 14 March 2025, 14-Mar-2025, 14 mars 2025
    (re.compile(r"(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[\s\-./]+([A-Za-zéûä]{3,9})\.?[\s\-./,]+(20\d\d)(?!\d)"), "dmy_name"),
    # March 14, 2025
    (re.compile(r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)(?!\d)"), "mdy_name"),
    # 14/03/2025, 14.03.2025 (day first: the convention outside the US; US filings come with API dates)
    (re.compile(r"(?<!\d)(\d{1,2})[/.](\d{1,2})[/.](20\d\d)(?!\d)"), "dmy"),
    # 20250314 in URLs
    (re.compile(r"(?<!\d)(20\d\d)(0[1-9]|1[0-2])([0-2]\d|3[01])(?!\d)"), "ymd"),
]
_YEAR = re.compile(r"(?<!\d)(20\d\d)(?!\d)")


def _month(name: str) -> int | None:
    n = name.lower().rstrip(".")
    return _MONTHS.get(n) or _MONTHS.get(n[:4]) or _MONTHS.get(n[:3])


def find_date(text: str | None) -> date | None:
    """First plausible calendar date in a string (link text, table row, URL)."""
    if not text:
        return None
    for rx, kind in _PATTERNS:
        for m in rx.finditer(text):
            a, b, c = m.groups()
            try:
                if kind == "ymd":
                    d = date(int(a), int(b), int(c))
                elif kind == "dmy":
                    d = date(int(c), int(b), int(a))
                elif kind == "dmy_name":
                    d = date(int(c), _month(b) or 0, int(a))
                else:
                    d = date(int(c), _month(a) or 0, int(b))
            except (ValueError, TypeError):
                continue
            if date(2000, 1, 1) <= d <= date.today() + timedelta(days=2):
                return d
    return None


def named_year(title: str | None) -> int | None:
    """The latest year a document title names ("Annual Report 2024" -> 2024; "FY2023/24" -> 2024)."""
    years = [int(y) for y in _YEAR.findall(title or "")]
    m = re.search(r"FY\s?'?(\d{2})(?!\d)", title or "", re.I)
    if m:
        years.append(2000 + int(m[1]))
    return max(years) if years else None


def http_date(value: str | None) -> date | None:
    try:
        return parsedate_to_datetime(value).date() if value else None
    except (TypeError, ValueError):
        return None


def choose(candidates: list[tuple[str, date | None]], title: str | None = None) -> tuple[date | None, str | None]:
    """First candidate in priority order that is not earlier than the year the document names."""
    floor = named_year(title)
    for source, d in candidates:
        if d and not (floor and d.year < floor):
            return d, source
    return None, None


def event_date(pub: date, published_at: datetime | None, tz: str, close: str) -> date:
    """First trading day the market could react. Weekends skipped; exchange holidays are not.

    shortcut: no holiday calendars; add exchange_calendars when the event study is built.
    """
    d = pub
    if published_at is not None:
        local = published_at.astimezone(ZoneInfo(tz))
        d = local.date()
        if local.time() >= time.fromisoformat(close):
            d += timedelta(days=1)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d
