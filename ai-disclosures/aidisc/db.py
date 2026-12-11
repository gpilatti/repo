"""SQLite storage. One row per sentence x word in `mentions`; the `output` view has the requested columns."""
from __future__ import annotations

import sqlite3
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY,
  exchange TEXT NOT NULL, country TEXT, name TEXT NOT NULL,
  ticker TEXT, yahoo_ticker TEXT, isin TEXT, lei TEXT, cik TEXT, wikidata TEXT,
  website TEXT, ir_url TEXT, rank INTEGER, rank_basis TEXT,
  UNIQUE (exchange, name)
);
CREATE TABLE IF NOT EXISTS documents (
  doc_id TEXT PRIMARY KEY,            -- includes the exchange: URL:BSE:<hash>, SEC:<accession>:LSE
  company_id INTEGER NOT NULL REFERENCES companies(id),
  source_type TEXT NOT NULL, url TEXT NOT NULL, title TEXT,
  date TEXT, date_source TEXT,        -- link | url | api | pdf_created | last_modified | inbox
  published_at TEXT,                  -- ISO timestamp when the source gives a time (SEC acceptance time)
  event_date TEXT,                    -- first trading day the market could react
  status TEXT NOT NULL DEFAULT 'discovered',  -- discovered | parsed | out_of_window | blocked | not_found | failed | no_text
  error TEXT, via TEXT, text_chars INTEGER, n_sentences INTEGER,
  discovered_at TEXT DEFAULT CURRENT_TIMESTAMP, parsed_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_doc_company ON documents(company_id);
CREATE TABLE IF NOT EXISTS mentions (
  id INTEGER PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES documents(doc_id),
  sentence_idx INTEGER NOT NULL, sentence TEXT NOT NULL,
  word TEXT NOT NULL, count INTEGER NOT NULL,
  sentiment TEXT,                      -- positive | neutral | negative
  label_source TEXT,                   -- model id | rules | skip_generic
  UNIQUE (doc_id, sentence_idx, word)
);
CREATE INDEX IF NOT EXISTS ix_mention_unlabelled ON mentions(sentiment) WHERE sentiment IS NULL;
CREATE TABLE IF NOT EXISTS todo (
  id INTEGER PRIMARY KEY,
  company_id INTEGER REFERENCES companies(id),
  url TEXT, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, done INTEGER DEFAULT 0,
  UNIQUE (company_id, url)
);
DROP VIEW IF EXISTS output;
CREATE VIEW output AS
SELECT c.exchange AS "Stock Exchange", c.country AS "Country", c.name AS "Company",
       d.date AS "Date", d.source_type AS "Source", m.word AS "Word",
       SUM(m.count) AS "Count", m.sentiment AS "Sentiment",
       c.ticker AS "Ticker", c.yahoo_ticker AS "Yahoo Ticker", d.event_date AS "Event Date",
       d.doc_id AS "Document ID", d.url AS "URL", d.date_source AS "Date Source"
FROM mentions m JOIN documents d USING (doc_id) JOIN companies c ON c.id = d.company_id
WHERE d.status = 'parsed'
GROUP BY d.doc_id, m.word, m.sentiment;
"""


def connect(path: str | Path = "data/aidisc.sqlite") -> sqlite3.Connection:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA foreign_keys=ON")
    con.executescript(SCHEMA)
    return con


def upsert_company(con, **c) -> int:
    cols = ["exchange", "country", "name", "ticker", "yahoo_ticker", "isin", "lei", "cik", "wikidata",
            "website", "ir_url", "rank", "rank_basis"]
    vals = [c.get(k) for k in cols]
    con.execute(f"""INSERT INTO companies ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})
                    ON CONFLICT (exchange, name) DO UPDATE SET
                    {','.join(f'{k}=coalesce(excluded.{k},{k})' for k in cols[2:])}""", vals)
    return con.execute("SELECT id FROM companies WHERE exchange=? AND name=?", (c["exchange"], c["name"])).fetchone()[0]


def add_document(con, **d) -> bool:
    """Insert if new. Returns True when inserted."""
    cols = ["doc_id", "company_id", "source_type", "url", "title", "date", "date_source", "published_at"]
    cur = con.execute(f"INSERT OR IGNORE INTO documents ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})",
                      [d.get(k) for k in cols])
    return cur.rowcount == 1


def add_todo(con, company_id, url, reason):
    con.execute("INSERT OR IGNORE INTO todo (company_id, url, reason) VALUES (?,?,?)", (company_id, url, reason))
