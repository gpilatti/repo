# aidisc: Data/AI mentions in listed-company disclosures

Database of sentences that mention Data/AI terms ("AI", "artificial intelligence", "generative AI",
"machine learning", "LLM", "analytics", "big data", "data"...) in disclosures of the largest companies
on the 15 largest stock exchanges, with each sentence's sentiment and the date it went public.
Share-price analysis is not included; ticker, Yahoo ticker and event date are stored for it.

## Run

```bash
pip install -e ".[browser,notebook,test]"
export AIDISC_CONTACT="Your Name your.email@example.com"   # required by SEC EDGAR, sent in the User-Agent
ant auth login            # or: export ANTHROPIC_API_KEY=...
aidisc run --exchanges NYSE,NASDAQ,EURONEXT --top 20 --start 2024-01-01 --skip-generic
```

Or open `notebooks/aidisc.ipynb`. Stages can run separately and resume: `universe`, `discover`,
`parse`, `label`, `export`, `todo`, `ingest-inbox` (see `aidisc -h`).

Everything lands in `data/`: `aidisc.sqlite`, `aidisc_output.csv`, `raw/` (download cache),
`todo.html` / `todo.csv` (manual downloads) and `inbox/` (where you drop them).

## Output (`output` view / CSV)

| Column | Meaning |
|---|---|
| Stock Exchange, Country, Company | Euronext country comes from the ISIN |
| Date | publication date |
| Source | annual_report, annual_shareholders_document, earnings_report, earnings_webcast, relevant_fact |
| Word, Count | canonical term and occurrences, per document and sentiment |
| Sentiment | positive / neutral / negative, how the sentence positions Data/AI for the company |
| Ticker, Yahoo Ticker, Event Date | for the later price study; Event Date = first trading day the market could react |
| Document ID, URL, Date Source | provenance |

Sentence-level rows are in the `mentions` table. Overlaps count once, longest wins
("generative AI" is not also "AI"). Document IDs include the exchange (`URL:BSE:<hash>`,
`SEC:<accession>:LSE`), so NSE and BSE are each complete: do not sum them.

## Where documents come from

1. **Filing APIs**: SEC EDGAR for any company with a CIK (10-K/20-F/40-F, DEF 14A, 8-K item 2.02
   as earnings with its EX-99 exhibits, other 8-K/6-K as relevant facts); ESEF/UKSEF annual
   reports from filings.xbrl.org by LEI for Euronext, London and Frankfurt.
2. **Company investor-relations site** (everyone not fully covered by EDGAR): found from the
   homepage, crawled two levels deep, links classified by `config/doc_types.yaml`.
3. **Blocked sites**: robots.txt is respected. On a block the crawler retries with a real headless
   browser (Playwright), then the Internet Archive copy. What is still missing goes to
   `data/todo.html`, which shows the link and the folder to save the file into
   (`YYYY-MM-DD_t<todo id>_name.pdf`); `aidisc ingest-inbox` picks it up.

No HTTP Range requests, ever: a CDN once cached a partial response and served truncated PDFs.

## Dates

Priority: link text or its table row → URL → SEC/ESEF API → PDF creation date (read from the full
download) → server Last-Modified (HEAD). Stored in `date_source`. A date earlier than the year the
document names is rejected. Documents dated outside the window get status `out_of_window` and are
excluded; archive files whose title year is before start year − 1 are skipped at crawl. SEC acceptance
times after the local close move the event date to the next trading day. Exchange holidays are not
modelled (weekends are).

## Sentiment

Claude (`claude-opus-5-5`, effort low, structured output, 30 sentences per request, server-side
refusal fallback). `AIDISC_MODEL=claude-haiku-5-5` for cheaper bulk runs (no refusal fallback).
`--skip-generic` labels sentences whose only match is plain "data" as neutral without calling Claude.
Without credentials, an offline keyword classifier is used: it is weak and only meant for testing;
`label_source` records which one labelled each sentence.

## Configuration

- `config/exchanges.yaml`: the 15 exchanges, domestic ISIN prefixes, ranking indices, Yahoo suffix,
  time zone and close. Caveats: NSE/BSE overlap; SIX Swiss, Nasdaq Nordic and ASX are near-ties for 13-15.
- `config/keywords.yaml`: terms and multilingual variants.
- `config/doc_types.yaml`: IR link classification.
- `aidisc universe --from-csv file.csv`: add or correct companies by hand (columns: exchange, name, and
  any of ticker, isin, lei, cik, website, ir_url, rank).

## Tests

```bash
pytest -q
```
Offline, with fixture pages and generated PDFs.
