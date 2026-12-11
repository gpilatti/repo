"""Document discovery. Each source yields Candidate documents for one company."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date


@dataclass
class Candidate:
    doc_id: str
    source_type: str
    url: str
    title: str | None = None
    date: date | None = None
    date_source: str | None = None
    published_at: str | None = None   # ISO timestamp with offset, when the source gives a time
