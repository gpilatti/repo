"""Text extraction, sentence splitting and Data/AI keyword matching."""
from __future__ import annotations

import io
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date
from functools import lru_cache

import yaml
from bs4 import BeautifulSoup

from . import CONFIG_DIR

_CJK = re.compile(r"[؀-ۿ぀-ヿ㐀-鿿가-힯]")


@dataclass(frozen=True)
class Matcher:
    regex: re.Pattern
    group_word: dict[str, str]   # regex group name -> canonical word
    generic: frozenset[str]

    def count(self, sentence: str) -> Counter:
        """Canonical word -> occurrences. Non-overlapping, longest alternative first."""
        return Counter(self.group_word[m.lastgroup] for m in self.regex.finditer(sentence))


@lru_cache(maxsize=None)
def load_matcher(path: str | None = None) -> Matcher:
    cfg = yaml.safe_load(open(path or CONFIG_DIR / "keywords.yaml", encoding="utf-8"))
    alts, group_word, generic = [], {}, set()
    for i, w in enumerate(cfg["words"]):
        for j, p in enumerate(w["patterns"]):
            body = p if _CJK.search(p) else rf"(?<!\w){p}(?!\w)"
            name = f"w{i}_{j}"
            group_word[name] = w["word"]
            # length of the literal is a good-enough proxy for "longest wins"
            body = body if w.get("case_sensitive") else f"(?i:{body})"
            alts.append((len(p), f"(?P<{name}>{body})"))
        if w.get("generic"):
            generic.add(w["word"])
    alts.sort(key=lambda a: -a[0])
    return Matcher(re.compile("|".join(a[1] for a in alts)), group_word, frozenset(generic))


_SENT_END = re.compile(r"(?<=[.!?])\s+(?=[\"'(\[]?[A-Z0-9À-ɏ])|(?<=[。！？；])|\n{2,}|(?<=\.)\n(?=[A-Z])")
_WS = re.compile(r"[ \t\r\f\v]+")


def sentences(text: str, max_len: int = 1500) -> list[str]:
    text = _WS.sub(" ", text)
    text = re.sub(r"(?<![.!?。！？:])\n(?!\n)", " ", text)   # join lines wrapped inside a sentence
    out = []
    for s in _SENT_END.split(text):
        s = s.strip()
        if len(s) < 3:
            continue
        # tables and lists produce run-ons; keep a sentence a readable size for labelling
        out.extend(s[i:i + max_len] for i in range(0, len(s), max_len))
    return out


def find_mentions(text: str, matcher: Matcher | None = None) -> list[tuple[int, str, Counter]]:
    m = matcher or load_matcher()
    return [(i, s, c) for i, s in enumerate(sentences(text)) if (c := m.count(s))]


# ---------------------------------------------------------------- extraction

def _pdf_date(raw: str | None) -> date | None:
    mm = re.match(r"(?:D:)?(\d{4})(\d{2})(\d{2})", raw or "")
    try:
        return date(int(mm[1]), int(mm[2]), int(mm[3])) if mm else None
    except ValueError:
        return None


def extract(content: bytes, content_type: str = "", url: str = "") -> tuple[str, date | None]:
    """Return (plain text, PDF creation date if any). Reads the full document."""
    head = content[:1024].lstrip()
    if head.startswith(b"%PDF") or "pdf" in content_type or url.lower().endswith(".pdf"):
        return _extract_pdf(content)
    if head[:5].lower() in (b"<?xml", b"<!doc", b"<html") or "html" in content_type or b"<" in head[:100]:
        soup = BeautifulSoup(content, "lxml")
        for t in soup(["script", "style", "noscript", "header", "footer", "nav"]):
            t.decompose()
        for t in soup.find_all(style=re.compile(r"display:\s*none")):   # iXBRL hidden facts
            t.decompose()
        return soup.get_text("\n"), None
    for enc in ("utf-8", "cp1252", "gb18030", "shift_jis", "euc-kr"):
        try:
            return content.decode(enc), None
        except UnicodeDecodeError:
            continue
    return content.decode("utf-8", "replace"), None


def _extract_pdf(content: bytes) -> tuple[str, date | None]:
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(content))
    meta = reader.metadata or {}
    created = _pdf_date(meta.get("/CreationDate")) or _pdf_date(meta.get("/ModDate"))
    pages = []
    for p in reader.pages:
        try:
            pages.append(p.extract_text() or "")
        except Exception:   # one broken page should not lose the document
            pages.append("")
    text = "\n\n".join(pages)
    if len(text.strip()) < 200 and len(reader.pages) > 2:
        import pdfplumber   # pypdf misses some CID-font layouts that pdfplumber handles
        with pdfplumber.open(io.BytesIO(content)) as pdf:
            text = "\n\n".join((pg.extract_text() or "") for pg in pdf.pages)
    return text, created
