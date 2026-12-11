"""Company investor-relations websites: find the IR section, follow its report/results/news
pages, classify document links into source types, and read a date from the link or its row."""
from __future__ import annotations

import hashlib
import logging
import re
from datetime import date
from functools import lru_cache
from urllib.parse import urljoin, urlsplit

import yaml
from bs4 import BeautifulSoup

from .. import CONFIG_DIR
from ..dates import find_date, named_year
from ..http import Blocked
from . import Candidate

log = logging.getLogger(__name__)
_DOC_EXT = re.compile(r"\.(pdf|htm|html|xhtml|txt)(?:$|[?#])", re.I)
_SKIP_EXT = re.compile(r"\.(jpe?g|png|gif|svg|zip|xlsx?|csv|docx?|pptx?|mp[34]|m4a|wav|ics|css|js)(?:$|[?#])", re.I)
_SECTION = re.compile(r"report|result|financial|publication|news|press|release|filing|announcement|disclosure|"
                      r"archive|library|document|download|earning|quarter|annual|event|presentation|agm|meeting|"
                      r"governance|regulator|公告|报告|報告|決算|資料|ライブラリ|공시|보고서|Bericht|Publikation|"
                      r"rapport|publica", re.I)


@lru_cache(maxsize=None)
def _rules():
    cfg = yaml.safe_load(open(CONFIG_DIR / "doc_types.yaml", encoding="utf-8"))
    types = [(t, re.compile("|".join(p), re.I)) for t, p in cfg["types"].items()]
    return types, re.compile("|".join(cfg["exclude"]), re.I), re.compile("|".join(cfg["ir_link_patterns"]), re.I)


def classify(text: str) -> str | None:
    types, exclude, _ = _rules()
    if exclude.search(text):
        return None
    return next((t for t, rx in types if rx.search(text)), None)


def _row_text(a) -> str:
    """Text of the table row / list item around a link: IR pages put the date there."""
    for parent in a.parents:
        if parent.name in ("tr", "li", "article") or (parent.name == "div" and len(parent.get_text(" ", strip=True)) < 300):
            return parent.get_text(" ", strip=True)
        if parent.name in ("table", "ul", "body"):
            break
    return ""


def _same_site(a: str, b: str) -> bool:
    ha, hb = urlsplit(a).netloc.lower(), urlsplit(b).netloc.lower()
    base = lambda h: ".".join(h.split(".")[-2:]) if not re.search(r"\.(co|com|ne|or)\.\w\w$", h) else ".".join(h.split(".")[-3:])
    return base(ha) == base(hb)


def _links(page_url: str, html: bytes):
    soup = BeautifulSoup(html, "lxml")
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if href.startswith(("mailto:", "tel:", "javascript:", "#")):
            continue
        text = " ".join(filter(None, [a.get_text(" ", strip=True), a.get("title"), a.get("aria-label")]))
        yield urljoin(page_url, href).split("#")[0], text, a


def find_ir_url(fetcher, website: str) -> str | None:
    _, _, ir_rx = _rules()
    try:
        page = fetcher.get(website)
    except Blocked:
        return None
    best = None
    for url, text, _ in _links(page.url, page.content):
        if ir_rx.search(text) or ir_rx.search(urlsplit(url).path):
            # prefer a link whose text is the IR section name, not a deep page
            score = (bool(ir_rx.search(text)), -url.count("/"))
            if best is None or score > best[0]:
                best = (score, url)
    return best[1] if best else None


def discover(fetcher, ir_url: str, exchange: str, start: date, end: date, max_pages: int = 40,
             max_depth: int = 2):
    """Breadth-first over IR pages on the company's own site. Yields Candidates; raises Blocked
    only when the IR entry page itself cannot be read."""
    seen_pages, seen_docs = set(), set()
    queue = [(ir_url, 0)]
    first = True
    while queue and len(seen_pages) < max_pages:
        url, depth = queue.pop(0)
        if url in seen_pages:
            continue
        seen_pages.add(url)
        try:
            page = fetcher.get(url)
        except Blocked:
            if first:
                raise
            continue
        first = False
        if b"%PDF" in page.content[:8]:
            continue
        for link, text, a in _links(page.url, page.content):
            if _SKIP_EXT.search(link) or not _same_site(link, ir_url) and not _DOC_EXT.search(link):
                continue
            label = f"{text} {link}"
            st = classify(label)
            is_doc = bool(re.search(r"\.pdf(?:$|[?#])", link, re.I)) or (st and _DOC_EXT.search(link))
            if is_doc and st:
                if link in seen_docs:
                    continue
                seen_docs.add(link)
                row = _row_text(a)
                year = named_year(text) or named_year(link)
                if year and year < start.year - 1:
                    continue   # old archive file
                d, src = find_date(text) or find_date(row), "link"
                if not d:
                    d, src = find_date(link), "url"
                if d and (d.year < (year or 0)):
                    d, src = None, None   # a date before the year the document names is wrong
                if d and not (start <= d <= end):
                    continue
                yield Candidate(f"URL:{exchange}:{hashlib.sha1(link.encode()).hexdigest()[:16]}", st, link,
                                (text or link.rsplit('/', 1)[-1])[:300], d, src if d else None)
            elif depth < max_depth and _same_site(link, ir_url) and _SECTION.search(label) and link not in seen_pages:
                year = named_year(text)
                if not (year and year < start.year - 1):
                    queue.append((link, depth + 1))
