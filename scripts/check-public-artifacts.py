#!/usr/bin/env python3
"""Fail publication if generated artifacts contain private dataset keys or canaries."""
import argparse
import json
import re
from pathlib import Path

PRIVATE_KEYS = {
    "holdings", "quantity", "quantities", "theses", "thesisText", "riskProfile",
    "riskProfiles", "positionSizeState", "portfolioSummary", "decisionSignals",
    "tickerAssessments", "watchlist_items", "portfolio_positions", "portfolio_transactions",
    "ticker_notes", "research_dispatches", "strategies", "dashboard_settings",
    "quarterly_reviews",
}
CANARIES = ("PAPERCLIP_PRIVATE_FIXTURE_CANARY", "PRIVATE_PORTFOLIO_FIXTURE_CANARY")
PRIVATE_HTML_KEY = re.compile(r'"(?:holdings|quantities|theses|thesisText|riskProfile|riskProfiles|portfolioSummary|tickerAssessments|watchlist_items|portfolio_positions|portfolio_transactions|ticker_notes|research_dispatches|dashboard_settings|quarterly_reviews)"\s*:')


def check_json(value, path="$"):
    if isinstance(value, dict):
        for key, child in value.items():
            if key in PRIVATE_KEYS:
                raise ValueError(f"private dataset key {path}.{key}")
            check_json(child, f"{path}.{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            check_json(child, f"{path}[{index}]")


def scan(path):
    paths = [path] if path.is_file() else sorted(p for p in path.rglob("*") if p.is_file() and p.suffix.lower() in {".json", ".html", ".js", ".txt", ".css"})
    for item in paths:
        content = item.read_text(encoding="utf-8")
        if any(canary in content for canary in CANARIES):
            raise ValueError(f"fixture canary in {item}")
        if item.suffix.lower() == ".json":
            check_json(json.loads(content))
        elif item.suffix.lower() == ".html" and PRIVATE_HTML_KEY.search(content):
            raise ValueError(f"private dataset key in {item}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paths", nargs="+", type=Path)
    args = parser.parse_args()
    for path in args.paths:
        if not path.exists():
            parser.error(f"missing artifact path: {path}")
        scan(path)
    print("Public artifact privacy check passed")


if __name__ == "__main__":
    main()
