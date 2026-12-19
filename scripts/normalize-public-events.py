#!/usr/bin/env python3
"""Build the public NormalizedEvent ledger from the fixed quote universe.

The first run sees only the latest quote bar and current company news window. Later
runs compare the saved public snapshot; neither source implies complete history.
"""
import argparse
import hashlib
import json
import math
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from _tickers import TICKERS

EVENT_FIELDS = {"id", "symbol", "type", "date", "observedAt", "title", "importance", "sourceCount", "sourceRefs", "summary"}
PE_LEVELS = (15, 25, 40)
PRICE_MOVE_PCT = 5.0


def timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.astimezone(timezone.utc).isoformat().replace("+00:00", "Z") if parsed.tzinfo else None
    except ValueError:
        return None


def number(value):
    if isinstance(value, bool):
        return None
    try:
        result = float(value)
        return result if math.isfinite(result) and result > 0 else None
    except (ValueError, TypeError):
        return None


def read_json(path):
    if not path.exists():
        return None
    with path.open(encoding="utf-8") as stream:
        return json.load(stream)


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(value, stream, indent=2, ensure_ascii=False)
            stream.write("\n")
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def public_url(raw):
    if not isinstance(raw, str):
        return None
    parts = urlsplit(raw.strip())
    if parts.scheme != "https" or not parts.netloc or parts.username or parts.password:
        return None
    return urlunsplit(("https", parts.netloc.lower(), parts.path.rstrip("/") or "/", "", ""))


def words(title):
    return set(re.findall(r"[a-z0-9]+", title.lower())) - {"the", "a", "an", "of", "and", "to", "in", "for", "on", "with", "at", "as"}


def similar(a, b):
    left, right = words(a), words(b)
    return bool(left and right) and len(left & right) / len(left | right) >= 0.6


def event_id(symbol, kind, date, key):
    digest = hashlib.sha256(f"{symbol}|{kind}|{date}|{key}".encode()).hexdigest()[:16]
    return f"evt_{digest}"


def add_event(events, candidate):
    # Existing events keep their first observation and ID. A later source can
    # enrich the same development, including across differently worded articles.
    for item in events:
        if item["symbol"] == candidate["symbol"] and item["type"] == candidate["type"] and item["date"] == candidate["date"]:
            same = item["id"] == candidate["id"] or (
                item["type"] == "other" and (
                    bool(set(item["sourceRefs"]) & set(candidate["sourceRefs"])) or
                    similar(item["title"], candidate["title"])
                )
            )
            if same:
                item["sourceRefs"] = sorted(set(item["sourceRefs"]) | set(candidate["sourceRefs"]))
                item["sourceCount"] = len(item["sourceRefs"])
                return
    events.append(candidate)


def make_event(symbol, kind, date, observed, title, source, summary, importance="medium", key=None):
    return {"id": event_id(symbol, kind, date, key or title.lower()), "symbol": symbol,
            "type": kind, "date": date, "observedAt": observed, "title": title,
            "importance": importance, "sourceCount": 1, "sourceRefs": [source], "summary": summary}


def validate_ledger(events):
    ids = set()
    for event in events:
        if set(event) != EVENT_FIELDS or event["symbol"] not in TICKERS or event["id"] in ids:
            raise ValueError("invalid public event ledger")
        if not timestamp(event["observedAt"]) or not event["sourceRefs"] or event["sourceCount"] != len(event["sourceRefs"]):
            raise ValueError("invalid public event metadata")
        ids.add(event["id"])


def build(quote_dir, company_dir, ledger_path, state_path, since=None):
    since = timestamp(since) if since else None
    previous = read_json(ledger_path)
    events = previous if isinstance(previous, list) else []
    validate_ledger(events)
    state = read_json(state_path) or {}
    if not isinstance(state, dict):
        raise ValueError("invalid public snapshot state")
    next_state = dict(state)
    changed = set()
    for symbol in TICKERS:
        quote = read_json(quote_dir / f"{symbol}.json")
        company = read_json(company_dir / f"{symbol}.json")
        if quote is None and company is None:
            continue
        if quote is not None and (not isinstance(quote, dict) or quote.get("symbol") != symbol):
            raise ValueError(f"invalid quote for {symbol}")
        if company is not None and (not isinstance(company, dict) or company.get("symbol") != symbol):
            raise ValueError(f"invalid company for {symbol}")
        old = state.get(symbol, {})
        if not isinstance(old, dict):
            raise ValueError(f"invalid prior state for {symbol}")
        current = dict(old)
        bars = quote.get("daily", []) if quote else []
        quote_observed = timestamp((quote or {}).get("meta", {}).get("generatedAt"))
        company_observed = timestamp((company or {}).get("generatedAt"))
        if not quote_observed and not company_observed:
            # No trustworthy first-observed time: keep prior history and state.
            continue
        if isinstance(bars, list) and bars:
            latest = bars[-1]
            prior_bar = old.get("bar")
            if not prior_bar and len(bars) > 1:
                prior_bar = bars[-2]  # bootstrap only the latest daily move
            if isinstance(prior_bar, dict) and isinstance(latest, dict) and quote_observed:
                before, after = number(prior_bar.get("close")), number(latest.get("close"))
                date = latest.get("date")
                # The saved prior close must be the immediately preceding bar.
                # Skipped fetch days cannot be described as a daily move.
                adjacent = len(bars) > 1 and bars[-2].get("date") == prior_bar.get("date")
                if adjacent and before and after and isinstance(date, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", date) and date > str(prior_bar.get("date", "")):
                    pct = (after / before - 1) * 100
                    if abs(pct) >= PRICE_MOVE_PCT:
                        direction = "rose" if pct > 0 else "fell"
                        title = f"{symbol} {direction} {abs(pct):.1f}% on {date}"
                        add_event(events, make_event(symbol, "price-move", date, quote_observed, title,
                            f"data/quotes/{symbol}.json", f"Daily close moved from {before:g} to {after:g} ({pct:+.1f}%).",
                            "high" if abs(pct) >= 10 else "medium", key="daily-close"))
                        changed.add(symbol)
            if isinstance(latest, dict) and number(latest.get("close")):
                current["bar"] = {"date": latest.get("date"), "close": latest.get("close")}
        metrics = (company or {}).get("metrics") or {}
        pe = number(metrics.get("trailingPE")) if isinstance(metrics, dict) else None
        old_pe = number(old.get("trailingPE"))
        if pe is not None and company_observed:
            if old_pe is not None:
                for level in PE_LEVELS:
                    if (old_pe < level <= pe) or (pe < level <= old_pe):
                        direction = "above" if pe >= level else "below"
                        date = company_observed[:10]
                        title = f"{symbol} trailing P/E crossed {direction} {level}"
                        add_event(events, make_event(symbol, "valuation-change", date, company_observed, title,
                            f"data/company/{symbol}.json", f"Trailing P/E changed from {old_pe:g} to {pe:g}.", key=f"pe-{level}-{direction}"))
                        changed.add(symbol)
            current["trailingPE"] = pe
        news = (company or {}).get("news") or []
        if not isinstance(news, list):
            raise ValueError(f"invalid news for {symbol}")
        for article in news:
            if not isinstance(article, dict):
                continue
            url = public_url(article.get("url"))
            published = timestamp(article.get("publishedAt"))
            title = article.get("title")
            if not url or not published or not isinstance(title, str) or not title.strip():
                continue
            date = published[:10]
            if not company_observed:
                continue
            candidate = make_event(symbol, "other", date, company_observed, title.strip(), url,
                                   title.strip(), key=url)
            before = len(events)
            add_event(events, candidate)
            if len(events) != before:
                changed.add(symbol)
        next_state[symbol] = current
    events.sort(key=lambda item: (item["date"], item["symbol"], item["id"]))
    validate_ledger(events)
    selected = sorted({event["symbol"] for event in events if since and event["observedAt"] > since} | changed)
    return events, next_state, selected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quotes", type=Path, default=Path("data/quotes"))
    parser.add_argument("--company", type=Path, default=Path("data/company"))
    parser.add_argument("--events", type=Path, default=Path("data/events/public.json"))
    parser.add_argument("--state", type=Path, default=Path("data/events/public-state.json"))
    parser.add_argument("--since", help="Previous brief/event timestamp; print affected public symbols")
    args = parser.parse_args()
    if args.since and not timestamp(args.since):
        parser.error("--since must be an ISO timestamp with timezone")
    events, state, selected = build(args.quotes, args.company, args.events, args.state, args.since)
    # Compute fully before either atomic write. A failed input leaves both prior files intact.
    atomic_json(args.events, events)
    atomic_json(args.state, state)
    print(json.dumps({"eventCount": len(events), "affectedSymbols": selected}))


if __name__ == "__main__":
    main()
