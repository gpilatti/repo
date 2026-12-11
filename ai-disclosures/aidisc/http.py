"""Polite HTTP: honest User-Agent, robots.txt, per-host pacing, retries, disk cache.

When a site blocks the plain client, legitimate fallbacks are tried in order:
  1. a real headless browser (Playwright/Chromium) for pages that need JavaScript or cookies,
  2. the Internet Archive's copy of the same URL,
and only then the URL goes to the manual to-do list (see manual.py).
No CAPTCHA solving, no stealth plugins, no ignoring robots.txt.

Never send HTTP Range requests: a CDN cached a partial response once and served truncated
PDFs to everyone. Whole files only; dates come from a HEAD request or from the parsed file.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

import requests

log = logging.getLogger(__name__)

CONTACT = os.environ.get("AIDISC_CONTACT", "")
UA = f"aidisc/0.1 academic research on corporate disclosures ({CONTACT or 'contact not set'})"
_CHALLENGE = re.compile(rb"cf-chl|challenge-platform|Just a moment\.\.\.|captcha|Access Denied|Request unsuccessful"
                        rb"|Incapsula|perimeterx|Pardon Our Interruption", re.I)
_MIN_GAP = {"www.sec.gov": 0.15, "data.sec.gov": 0.15, "efts.sec.gov": 0.15}   # SEC allows 10 req/s


class Blocked(Exception):
    """The site refused us after every legitimate fallback. Goes to the manual list."""


class NotFound(Blocked):
    """404: nothing to fetch, and nothing for the human to do either."""


@dataclass
class Page:
    url: str
    content: bytes
    content_type: str
    last_modified: str | None
    via: str   # direct | browser | archive | cache


class Fetcher:
    def __init__(self, cache_dir: str | Path = "data/raw", delay: float = 1.0, use_browser: bool = True,
                 use_archive: bool = True, timeout: int = 60):
        self.cache = Path(cache_dir)
        self.cache.mkdir(parents=True, exist_ok=True)
        self.delay, self.use_browser, self.use_archive, self.timeout = delay, use_browser, use_archive, timeout
        self.s = requests.Session()
        self.s.headers.update({"User-Agent": UA, "Accept-Language": "en,*;q=0.5",
                               "Accept": "text/html,application/xhtml+xml,application/pdf,application/json,*/*;q=0.8"})
        self._robots: dict[str, RobotFileParser | None] = {}
        self._last: dict[str, float] = {}
        self._lock = threading.Lock()
        self._browser = None

    # ------------------------------------------------------------ helpers
    def _pace(self, host: str):
        with self._lock:
            gap = _MIN_GAP.get(host, self.delay)
            wait = self._last.get(host, 0) + gap - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self._last[host] = time.monotonic()

    def allowed(self, url: str) -> bool:
        p = urlsplit(url)
        key = f"{p.scheme}://{p.netloc}"
        if key not in self._robots:
            rp = RobotFileParser()
            try:
                r = self.s.get(key + "/robots.txt", timeout=20)
                rp.parse(r.text.splitlines() if r.status_code == 200 else [])
            except requests.RequestException:
                rp.parse([])
            self._robots[key] = rp
        return self._robots[key].can_fetch(UA, url)

    def _request(self, method: str, url: str, **kw) -> requests.Response:
        headers = {k: v for k, v in kw.pop("headers", {}).items() if k.lower() != "range"}
        host = urlsplit(url).netloc
        for attempt in range(4):
            self._pace(host)
            try:
                r = self.s.request(method, url, headers=headers, timeout=self.timeout, allow_redirects=True, **kw)
            except requests.RequestException as e:
                if attempt == 3:
                    raise
                log.debug("retry %s: %s", url, e)
                time.sleep(2 ** attempt)
                continue
            if r.status_code in (429, 500, 502, 503, 504) and attempt < 3:
                retry_after = r.headers.get("Retry-After", "")
                time.sleep(min(int(retry_after) if retry_after.isdigit() else 2 ** (attempt + 1), 120))
                continue
            return r
        return r

    def _cache_path(self, url: str) -> Path:
        return self.cache / hashlib.sha256(url.encode()).hexdigest()[:32]

    # ------------------------------------------------------------ public
    def head_last_modified(self, url: str) -> str | None:
        try:
            r = self._request("HEAD", url)
            return r.headers.get("Last-Modified") if r.ok else None
        except requests.RequestException:
            return None

    def get_json(self, url: str, **kw):
        r = self._request("GET", url, **kw)
        r.raise_for_status()
        return r.json()

    def get(self, url: str, cache: bool = True) -> Page:
        cp = self._cache_path(url)
        if cache and cp.exists():
            meta = json.loads(cp.with_suffix(".json").read_text())
            return Page(url, cp.read_bytes(), meta["ct"], meta.get("lm"), "cache")
        if not self.allowed(url):
            raise Blocked(f"robots.txt disallows {url}")
        page = None
        try:
            r = self._request("GET", url)
            if r.ok and not (len(r.content) < 50_000 and _CHALLENGE.search(r.content[:50_000])
                             and b"%PDF" not in r.content[:8]):
                page = Page(r.url, r.content, r.headers.get("Content-Type", ""), r.headers.get("Last-Modified"), "direct")
            elif r.status_code == 404:
                raise NotFound(f"404 {url}")
            else:
                log.info("blocked (%s) %s", r.status_code, url)
        except requests.RequestException as e:
            log.info("network error %s: %s", url, e)
        if page is None and self.use_browser:
            page = self._via_browser(url)
        if page is None and self.use_archive:
            page = self._via_archive(url)
        if page is None:
            raise Blocked(f"blocked after browser and archive fallbacks: {url}")
        if cache:
            cp.write_bytes(page.content)
            cp.with_suffix(".json").write_text(json.dumps({"url": url, "ct": page.content_type, "lm": page.last_modified,
                                                           "via": page.via}))
        return page

    def _via_browser(self, url: str) -> Page | None:
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            return None
        try:
            if self._browser is None:
                self._pw = sync_playwright().start()
                self._browser = self._pw.chromium.launch()
                self._ctx = self._browser.new_context(accept_downloads=True)
            pg = self._ctx.new_page()
            try:
                if re.search(r"\.pdf($|\?)", url, re.I):
                    # the browser keeps cookies set by the site's JS check; reuse them for the file
                    resp = self._ctx.request.get(url, timeout=self.timeout * 1000)
                    if resp.ok and resp.body()[:4] == b"%PDF":
                        return Page(url, resp.body(), "application/pdf", resp.headers.get("last-modified"), "browser")
                    pg.goto(url.rsplit("/", 1)[0] + "/", timeout=self.timeout * 1000)
                    resp = self._ctx.request.get(url, timeout=self.timeout * 1000)
                    ok = resp.ok and resp.body()[:4] == b"%PDF"
                    return Page(url, resp.body(), "application/pdf", resp.headers.get("last-modified"), "browser") if ok else None
                resp = pg.goto(url, wait_until="networkidle", timeout=self.timeout * 1000)
                html = pg.content().encode()
                if resp and resp.ok and not _CHALLENGE.search(html[:50_000]):
                    return Page(pg.url, html, "text/html", resp.headers.get("last-modified"), "browser")
            finally:
                pg.close()
        except Exception as e:   # browser trouble must not stop the crawl
            log.info("browser fallback failed %s: %s", url, e)
        return None

    def _via_archive(self, url: str) -> Page | None:
        try:
            snap = self.s.get("https://archive.org/wayback/available", params={"url": url}, timeout=30).json()
            closest = snap.get("archived_snapshots", {}).get("closest") or {}
            if not closest.get("available"):
                return None
            # id_ returns the original bytes without the archive toolbar
            raw = re.sub(r"/web/(\d+)/", r"/web/\1id_/", closest["url"])
            r = self._request("GET", raw)
            if r.ok:
                return Page(url, r.content, r.headers.get("Content-Type", ""), None, "archive")
        except (requests.RequestException, ValueError) as e:
            log.info("archive fallback failed %s: %s", url, e)
        return None

    def close(self):
        if self._browser is not None:
            self._browser.close()
            self._pw.stop()
