"""aidisc command line. Run `aidisc run` for everything, or the stages one by one."""
from __future__ import annotations

import argparse
import logging
from datetime import date
from pathlib import Path

from . import db, manual, pipeline, universe
from .http import Fetcher
from .sentiment import MODEL, Classifier


def main(argv=None):
    ap = argparse.ArgumentParser(prog="aidisc", description=__doc__)
    ap.add_argument("--data", default="data", help="data folder (database, raw cache, inbox, to-do)")
    ap.add_argument("-v", "--verbose", action="store_true")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def window(p):
        p.add_argument("--start", type=date.fromisoformat, default=date(date.today().year - 2, 1, 1))
        p.add_argument("--end", type=date.fromisoformat, default=date.today())

    def exch(p):
        p.add_argument("--exchanges", default="all", help="comma-separated codes from config/exchanges.yaml")

    p = sub.add_parser("universe", help="build the company list")
    exch(p)
    p.add_argument("--top", type=int, default=50)
    p.add_argument("--from-csv", help="add/correct companies from a CSV (exchange,name,ticker,isin,website,ir_url,...)")

    p = sub.add_parser("discover", help="find documents (filing APIs, then company IR sites)")
    exch(p), window(p)
    p.add_argument("--no-ir", action="store_true", help="filing APIs only")

    p = sub.add_parser("parse", help="download, extract text, date, find mentions")
    window(p)
    p.add_argument("--limit", type=int)

    p = sub.add_parser("label", help="sentiment per sentence")
    p.add_argument("--model", default=MODEL)
    p.add_argument("--skip-generic", action="store_true", help="plain 'data' sentences -> neutral, not sent to Claude")
    p.add_argument("--offline", action="store_true", help="keyword rules only (weak; for testing)")

    p = sub.add_parser("export", help="write the output table")
    p.add_argument("path", nargs="?", help="default: <data>/aidisc_output.csv")

    sub.add_parser("todo", help="write todo.csv and todo.html for manual downloads")
    sub.add_parser("ingest-inbox", help="add files saved by hand into data/inbox")

    p = sub.add_parser("run", help="universe + discover + parse + label + export + todo")
    exch(p), window(p)
    p.add_argument("--top", type=int, default=50)
    p.add_argument("--skip-generic", action="store_true")
    p.add_argument("--offline", action="store_true")
    p.add_argument("--model", default=MODEL)

    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.DEBUG if a.verbose else logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    data = Path(a.data)
    con = db.connect(data / "aidisc.sqlite")
    codes = list(universe.exchanges()) if getattr(a, "exchanges", "all") == "all" else a.exchanges.upper().split(",")
    f = Fetcher(data / "raw")
    try:
        if a.cmd in ("universe", "run"):
            if getattr(a, "from_csv", None):
                print("companies loaded:", universe.load_csv(con, a.from_csv))
            else:
                print("companies:", universe.build(con, f, codes, a.top))
        if a.cmd in ("discover", "run"):
            print("new documents:", pipeline.discover(con, f, codes, a.start, a.end, ir=not getattr(a, "no_ir", False)))
        if a.cmd == "ingest-inbox":
            print("inbox files added:", manual.ingest_inbox(con, data))
        if a.cmd in ("parse", "run", "ingest-inbox"):
            start, end = getattr(a, "start", date(2000, 1, 1)), getattr(a, "end", date.today())
            print("parsed:", pipeline.parse(con, f, start, end, getattr(a, "limit", None)))
        if a.cmd in ("label", "run"):
            clf = Classifier(a.model, use_api=False if a.offline else None)
            print(f"labelled with {clf.source}:", pipeline.label(con, clf, a.skip_generic))
        if a.cmd in ("export", "run"):
            print("written:", pipeline.export(con, getattr(a, "path", None) or data / "aidisc_output.csv"))
        if a.cmd in ("todo", "run"):
            print("to-do:", *manual.write_todo(con, data))
    finally:
        f.close()


if __name__ == "__main__":
    main()
