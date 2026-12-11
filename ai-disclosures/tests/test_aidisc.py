from datetime import date, datetime
from zoneinfo import ZoneInfo

import pytest

from aidisc import db, dates, manual, pipeline
from aidisc.http import Blocked, Fetcher, NotFound, Page
from aidisc.sentiment import Classifier, rules_label
from aidisc.sources import ir_site, sec
from aidisc.text import extract, find_mentions, load_matcher


def make_pdf(text: str, created: str = "D:20250312101500") -> bytes:
    """Smallest valid one-page PDF with extractable text."""
    lines = text.replace("(", "").replace(")", "").split("\n")
    stream = "BT /F1 10 Tf 40 800 Td 12 TL " + " ".join(f"({l}) '" for l in lines) + " ET"
    objs = ["<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
            "/Resources << /Font << /F1 5 0 R >> >> >>",
            f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            f"<< /CreationDate ({created}) >>"]
    out, offsets = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n".encode()
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += "".join(f"{o:010d} 00000 n \n" for o in offsets).encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n{xref}\n%%EOF".encode()
    return out


# ------------------------------------------------------------------ matching
def test_longest_match_wins_and_counts():
    m = load_matcher()
    assert m.count("We invest in generative AI and AI chips.") == {"generative AI": 1, "AI": 1}
    assert m.count("AI-driven growth; SAID; MAIN") == {"AI": 1}
    assert m.count("Our LLMs use machine-learning and big data.") == {"LLM": 1, "machine learning": 1, "big data": 1}
    assert m.count("我们投资人工智能和大数据。") == {"artificial intelligence": 1, "big data": 1}
    assert m.count("Künstliche Intelligenz und KI") == {"artificial intelligence": 1, "AI": 1}
    assert "data" in m.generic


def test_mentions_per_sentence():
    text = "Revenue grew. We launched an AI assistant. Market data is from Bloomberg."
    got = [(s, dict(c)) for _, s, c in find_mentions(text)]
    assert got == [("We launched an AI assistant.", {"AI": 1}), ("Market data is from Bloomberg.", {"data": 1})]


def test_pdf_extract_and_creation_date():
    text, created = extract(make_pdf("Annual Report 2024\nWe use artificial intelligence."))
    assert "artificial intelligence" in text and created == date(2025, 3, 12)


# ------------------------------------------------------------------ dates
@pytest.mark.parametrize("s,expected", [
    ("Results 14 March 2025", date(2025, 3, 14)),
    ("March 14, 2025 press release", date(2025, 3, 14)),
    ("2025年3月14日 公告", date(2025, 3, 14)),
    ("/files/2025/20250314_q4.pdf", date(2025, 3, 14)),
    ("14.03.2025", date(2025, 3, 14)),
    ("Annual Report 2024", None),
])
def test_find_date(s, expected):
    assert dates.find_date(s) == expected


def test_choose_rejects_dates_before_named_year():
    d, src = dates.choose([("pdf_created", date(2023, 5, 1)), ("last_modified", date(2025, 4, 2))], "Annual Report 2024")
    assert (d, src) == (date(2025, 4, 2), "last_modified")


def test_event_date():
    ny = ZoneInfo("America/New_York")
    after_close = datetime(2025, 3, 14, 16, 30, tzinfo=ny)    # Friday after the close -> Monday
    assert dates.event_date(date(2025, 3, 14), after_close, "America/New_York", "16:00") == date(2025, 3, 17)
    assert dates.event_date(date(2025, 3, 15), None, "Europe/Paris", "17:30") == date(2025, 3, 17)   # Saturday
    assert dates.event_date(date(2025, 3, 13), None, "Europe/Paris", "17:30") == date(2025, 3, 13)


# ------------------------------------------------------------------ classification
@pytest.mark.parametrize("label,expected", [
    ("Annual Report 2024 (PDF)", "annual_report"),
    ("2024年半年度报告", "earnings_report"),
    ("2024年年度报告", "annual_report"),
    ("Q3 2025 results press release", "earnings_report"),
    ("Q3 2025 earnings call transcript", "earnings_webcast"),
    ("Notice of Annual General Meeting 2025", "annual_shareholders_document"),
    ("Segment information", None),
    ("Outcome of Board Meeting - Intimation", "relevant_fact"),
    ("Privacy policy", None),
])
def test_ir_classify(label, expected):
    assert ir_site.classify(label) == expected


def test_sec_classify():
    assert sec.classify("10-K", "") == "annual_report"
    assert sec.classify("8-K", "2.02,9.01") == "earnings_report"
    assert sec.classify("8-K", "7.01,9.01") == "relevant_fact"
    assert sec.classify("8-K", "5.07") is None
    assert sec.classify("DEF 14A", "") == "annual_shareholders_document"


def test_rules_sentiment():
    assert rules_label("We invest in AI to improve efficiency.") == "positive"
    assert rules_label("AI could adversely affect our business and create regulatory risk.") == "negative"
    assert rules_label("Market data as of 31 December.") == "neutral"


# ------------------------------------------------------------------ http
def test_never_sends_range_and_detects_challenge(tmp_path, monkeypatch):
    sent = []

    class R:
        status_code, ok, url, headers = 200, True, "https://x.test/a", {"Content-Type": "text/html"}
        content = b"<html><title>Just a moment...</title>cf-chl</html>"

    f = Fetcher(tmp_path, delay=0, use_browser=False, use_archive=False)
    monkeypatch.setattr(f, "allowed", lambda url: True)
    monkeypatch.setattr(f.s, "request", lambda m, u, headers=None, **kw: sent.append(headers) or R())
    f._request("GET", "https://x.test/a", headers={"Range": "bytes=0-100", "X": "1"})
    assert sent[-1] == {"X": "1"}
    with pytest.raises(Blocked):
        f.get("https://x.test/a")


# ------------------------------------------------------------------ end to end (offline)
class FakeFetcher:
    def __init__(self, pages):
        self.pages = pages

    def get(self, url, cache=True):
        if url not in self.pages:
            raise NotFound(url)
        v = self.pages[url]
        if isinstance(v, Exception):
            raise v
        return Page(url, v, "application/pdf" if v[:4] == b"%PDF" else "text/html", None, "direct")

    def head_last_modified(self, url):
        return "Wed, 02 Apr 2025 10:00:00 GMT"

    def close(self):
        pass


IR = "https://corp.example/investors"
IR_HTML = f"""<html><body>
<a href="/">Home</a>
<table>
 <tr><td>12 Mar 2025</td><td><a href="{IR}/ar2024.pdf">Annual Report 2024</a></td></tr>
 <tr><td><a href="{IR}/q1-2025-results.pdf">Q1 2025 results</a></td></tr>
 <tr><td>3 Feb 2019</td><td><a href="{IR}/ar2018.pdf">Annual Report 2018</a></td></tr>
 <tr><td>20 Jun 2025</td><td><a href="{IR}/agm.pdf">Notice of AGM 2025</a></td></tr>
</table>
<a href="{IR}/news">News and press releases</a>
</body></html>""".encode()
NEWS_HTML = f"""<html><body><ul><li>5 May 2025 <a href="{IR}/news/ai-partnership.html">Press release: AI partnership</a></li></ul></body></html>""".encode()
PR_HTML = b"<html><body><p>Corp announces a partnership to deploy generative AI across its plants. " \
          b"The agreement expands our analytics platform.</p></body></html>"


def test_end_to_end(tmp_path):
    pages = {
        IR: IR_HTML, f"{IR}/news": NEWS_HTML, f"{IR}/news/ai-partnership.html": PR_HTML,
        f"{IR}/ar2024.pdf": make_pdf("We invest in artificial intelligence to improve efficiency.\n"
                                     "Cyber attacks using AI are a risk to our business.\nMarket data is from Bloomberg."),
        f"{IR}/q1-2025-results.pdf": make_pdf("Q1 2025 trading statement for the quarter.\nMachine learning improved our margins.", created="D:20250430"),
        f"{IR}/agm.pdf": Blocked("blocked after browser and archive fallbacks"),
    }
    f = FakeFetcher(pages)
    con = db.connect(tmp_path / "t.sqlite")
    cid = db.upsert_company(con, exchange="EURONEXT", name="Corp SA", country="France", ticker="CRP",
                            yahoo_ticker="CRP.PA", isin="FR0000000001", ir_url=IR)
    con.commit()

    n = pipeline.discover(con, f, ["EURONEXT"], date(2025, 1, 1), date(2025, 12, 31))
    docs = {r["url"].rsplit("/", 1)[-1]: dict(r) for r in con.execute("SELECT * FROM documents")}
    assert n == 4 and "ar2018.pdf" not in docs          # old archive file skipped at crawl
    assert docs["ar2024.pdf"]["date"] == "2025-03-12" and docs["ar2024.pdf"]["date_source"] == "link"
    assert docs["ai-partnership.html"]["source_type"] == "relevant_fact"
    assert docs["agm.pdf"]["source_type"] == "annual_shareholders_document"

    stats = pipeline.parse(con, f, date(2025, 1, 1), date(2025, 12, 31))
    assert stats == {"parsed": 3, "blocked": 1}
    q1 = con.execute("SELECT date, date_source FROM documents WHERE url LIKE '%q1-2025%'").fetchone()
    assert tuple(q1) == ("2025-04-30", "pdf_created")
    assert con.execute("SELECT count(*) FROM todo WHERE url LIKE '%agm.pdf'").fetchone()[0] == 1

    clf = Classifier(use_api=False)
    assert pipeline.label(con, clf, skip_generic=True) == 6
    out = pipeline.output(con)
    assert list(out.columns[:8]) == ["Stock Exchange", "Country", "Company", "Date", "Source", "Word", "Count", "Sentiment"]
    got = {(r.Source, r.Word, r.Sentiment) for r in out.itertuples()}
    assert ("annual_report", "artificial intelligence", "positive") in got
    assert ("annual_report", "AI", "negative") in got
    assert ("annual_report", "data", "neutral") in got
    assert ("relevant_fact", "generative AI", "positive") in got
    assert (out["Event Date"] >= out["Date"]).all()

    csv_path, html_path = manual.write_todo(con, tmp_path)
    assert "agm.pdf" in html_path.read_text()

    # the human saves the blocked file into the inbox, named with its to-do id
    tid = con.execute("SELECT id FROM todo WHERE url LIKE '%agm.pdf'").fetchone()[0]
    inbox = manual.inbox_dir(tmp_path, "EURONEXT", cid, "annual_shareholders_document")
    inbox.mkdir(parents=True)
    (inbox / f"2025-06-20_t{tid}_agm.pdf").write_bytes(make_pdf("Notice of the annual general meeting 2025.\nThe board will vote on our AI governance policy."))
    assert manual.ingest_inbox(con, tmp_path) == 1
    assert pipeline.parse(con, f, date(2025, 1, 1), date(2025, 12, 31)) == {"parsed": 1}
    assert con.execute("SELECT done FROM todo WHERE id=?", (tid,)).fetchone()[0] == 1


def test_out_of_window_after_parse(tmp_path):
    url = f"{IR}/report.pdf"
    f = FakeFetcher({IR: f'<a href="{url}">Annual report</a>'.encode(),
                     url: make_pdf("AI everywhere in this report text.", created="D:20230101")})
    con = db.connect(tmp_path / "t.sqlite")
    db.upsert_company(con, exchange="LSE", name="Old plc", ir_url=IR)
    pipeline.discover(con, f, ["LSE"], date(2025, 1, 1), date(2025, 12, 31))
    assert pipeline.parse(con, f, date(2025, 1, 1), date(2025, 12, 31)) == {"out_of_window": 1}
    assert pipeline.output(con).empty


def test_claude_path_mocked():
    from types import SimpleNamespace as NS
    from aidisc import sentiment
    calls = []

    def parse(**kw):
        calls.append(kw)
        n = kw["messages"][0]["content"].count("<s id=")
        labels = [sentiment._Item(id=j, sentiment="positive") for j in range(n) if j != 1]   # one id missing
        return NS(stop_reason="end_turn", parsed_output=sentiment._Batch(labels=labels), model=kw["model"])

    clf = Classifier(use_api=False)
    clf.client = NS(beta=NS(messages=NS(parse=parse)))
    out = clf.label(["We launched an AI tool."] * 31 + ["AI is a risk to us."])
    assert len(calls) == 2 and len(out) == 32                       # batches of 30
    assert calls[0]["fallbacks"] == "default" and calls[0]["output_config"] == {"effort": "low"}
    assert out[0] == ("positive", "claude-opus-5-5") and out[1][1] == "rules"   # missing id falls back to rules


def test_sec_discover_shapes():
    sub = {"filings": {"files": [], "recent": {
        "accessionNumber": ["0000320193-25-000008", "0000320193-25-000009", "0000320193-23-000001"],
        "filingDate": ["2025-01-30", "2025-02-25", "2023-01-02"],
        "acceptanceDateTime": ["2025-01-30T16:30:31.000Z", "2025-02-25T08:00:00.000Z", "2023-01-02T08:00:00.000Z"],
        "form": ["8-K", "DEF 14A", "10-K"], "items": ["2.02,9.01", "", ""],
        "primaryDocument": ["a8-k.htm", "def14a.htm", "10k.htm"], "primaryDocDescription": ["8-K", "", ""]}}}
    f = type("F", (), {"get_json": lambda self, url, **kw: sub})()
    got = list(sec.discover(f, "320193", "NASDAQ", date(2025, 1, 1), date(2025, 12, 31)))
    assert [c.source_type for c in got] == ["earnings_report", "annual_shareholders_document"]
    assert got[0].doc_id == "SEC:0000320193-25-000008:NASDAQ"
    assert got[0].url == "https://www.sec.gov/Archives/edgar/data/320193/000032019325000008/a8-k.htm"
    ev = dates.event_date(got[0].date, datetime.fromisoformat(got[0].published_at), "America/New_York", "16:00")
    assert ev == date(2025, 1, 31)   # filed after the close


def test_universe_domestic_and_ranking(tmp_path, monkeypatch):
    from aidisc import universe
    monkeypatch.setattr(universe, "_qids", lambda f, labels, kind: ["Q1"])
    monkeypatch.setattr(universe, "_index_members", lambda f, labels: [{"Qidx"}])
    monkeypatch.setattr(universe, "_index_csv", lambda f, urls: [])
    rows = [
        {"c": "x/Qbig", "cLabel": "Famous NV", "isin": "NL0000000001", "links": "90", "rev": "1e9", "ticker": "FAM"},
        {"c": "x/Qidx", "cLabel": "Index SA", "isin": "FR0000000002", "links": "10", "rev": "5e8", "ticker": "IDX"},
        {"c": "x/Qrev", "cLabel": "Revenue SA", "isin": "FR0000000003", "links": "5", "rev": "9e10", "ticker": "REV"},
        {"c": "x/Quni", "cLabel": "Unilever", "isin": "GB00B10RZP78", "links": "200", "rev": "6e10"},
        {"c": "x/Qnoi", "cLabel": "No ISIN SpA", "cc": "IT", "links": "1"},
    ]
    monkeypatch.setattr(universe, "_sparql", lambda f, q: rows)
    con = db.connect(tmp_path / "t.sqlite")
    universe.build(con, None, ["EURONEXT"], top=10)
    got = [tuple(r) for r in con.execute("SELECT name, rank, country, yahoo_ticker FROM companies ORDER BY rank")]
    assert got == [("Index SA", 1, "France", "IDX.PA"), ("Revenue SA", 2, "France", "REV.PA"),
                   ("Famous NV", 3, "Netherlands", "FAM.AS"), ("No ISIN SpA", 4, "Italy", None)]
