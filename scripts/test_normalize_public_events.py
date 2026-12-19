import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("public_events", Path(__file__).with_name("normalize-public-events.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PublicEventTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.quotes = self.root / "quotes"
        self.company = self.root / "company"
        self.quotes.mkdir()
        self.company.mkdir()
        self.ledger = self.root / "public.json"
        self.state = self.root / "state.json"

    def write(self, folder, symbol, value):
        (folder / f"{symbol}.json").write_text(json.dumps(value), encoding="utf-8")

    def run_build(self, since=None):
        events, state, changed = module.build(self.quotes, self.company, self.ledger, self.state, since)
        module.atomic_json(self.ledger, events)
        module.atomic_json(self.state, state)
        return events, changed

    def test_news_deduplicates_development_and_keeps_first_observation(self):
        self.write(self.company, "MSFT", {"symbol": "MSFT", "generatedAt": "2026-12-15T12:00:00Z", "news": [
            {"title": "Microsoft signs cloud contract with City A", "url": "https://example.com/first?utm_source=feed", "publishedAt": "2026-12-15T10:00:00Z"},
            {"title": "Microsoft signs cloud contract with City A today", "url": "https://another.com/second", "publishedAt": "2026-12-15T11:00:00Z"}]})
        first, changed = self.run_build()
        self.assertEqual(len(first), 1)
        self.assertEqual(first[0]["sourceCount"], 2)
        self.assertEqual(changed, ["MSFT"])
        self.assertNotIn("utm_", first[0]["sourceRefs"][0])
        again, changed = self.run_build("2026-12-15T12:00:00Z")
        self.assertEqual(again, first)
        self.assertEqual(changed, [])
        self.write(self.company, "MSFT", {"symbol": "MSFT", "generatedAt": "2026-12-16T12:00:00Z", "news": []})
        retained, _ = self.run_build()
        self.assertEqual(retained, first)

    def test_price_and_valuation_crossings_are_incremental(self):
        bars = [{"date": "2026-12-14", "close": 100}, {"date": "2026-12-15", "close": 106}]
        self.write(self.quotes, "AAPL", {"symbol": "AAPL", "meta": {"generatedAt": "2026-12-15T22:00:00Z"}, "daily": bars})
        self.write(self.company, "AAPL", {"symbol": "AAPL", "generatedAt": "2026-12-15T22:00:00Z", "metrics": {"trailingPE": 24}, "news": []})
        first, _ = self.run_build()
        self.assertEqual([event["type"] for event in first], ["price-move"])
        self.assertEqual(first[0]["date"], "2026-12-15")
        bars.append({"date": "2026-12-16", "close": 112})
        self.write(self.quotes, "AAPL", {"symbol": "AAPL", "meta": {"generatedAt": "2026-12-16T22:00:00Z"}, "daily": bars})
        self.write(self.company, "AAPL", {"symbol": "AAPL", "generatedAt": "2026-12-16T22:00:00Z", "metrics": {"trailingPE": 26}, "news": []})
        second, changed = self.run_build("2026-12-15T23:00:00Z")
        self.assertEqual(len(second), 3)
        self.assertEqual(changed, ["AAPL"])
        self.assertEqual(len({item["id"] for item in second}), 3)
        repeated, changed = self.run_build("2026-12-16T22:00:00Z")
        self.assertEqual(repeated, second)
        self.assertEqual(changed, [])

    def test_bad_enrichment_keeps_prior_files(self):
        self.write(self.company, "MSFT", {"symbol": "MSFT", "generatedAt": "2026-12-15T12:00:00Z", "news": [
            {"title": "Public update", "url": "https://example.com/news", "publishedAt": "2026-12-15T10:00:00Z"}]})
        self.run_build()
        before = (self.ledger.read_bytes(), self.state.read_bytes())
        self.write(self.company, "MSFT", {"symbol": "MSFT", "generatedAt": "2026-12-16T12:00:00Z", "news": {"bad": True}})
        with self.assertRaises(ValueError):
            self.run_build()
        self.assertEqual(before, (self.ledger.read_bytes(), self.state.read_bytes()))

    def test_skipped_quote_snapshot_does_not_fabricate_daily_move(self):
        bars = [{"date": "2026-12-14", "close": 100}, {"date": "2026-12-15", "close": 101}]
        self.write(self.quotes, "AAPL", {"symbol": "AAPL", "meta": {"generatedAt": "2026-12-15T22:00:00Z"}, "daily": bars})
        self.run_build()
        bars.extend([{"date": "2026-12-16", "close": 105}, {"date": "2026-12-17", "close": 112}])
        self.write(self.quotes, "AAPL", {"symbol": "AAPL", "meta": {"generatedAt": "2026-12-17T22:00:00Z"}, "daily": bars})
        events, changed = self.run_build("2026-12-17T23:00:00+01:00")
        self.assertEqual(events, [])
        self.assertEqual(changed, [])

    def test_distinct_valuation_crossings_keep_distinct_ids(self):
        self.write(self.company, "MSFT", {"symbol": "MSFT", "generatedAt": "2026-12-15T12:00:00Z", "metrics": {"trailingPE": 14}, "news": []})
        self.run_build()
        self.write(self.company, "MSFT", {"symbol": "MSFT", "generatedAt": "2026-12-16T12:00:00Z", "metrics": {"trailingPE": 42}, "news": []})
        events, changed = self.run_build()
        self.assertEqual(len(events), 3)
        self.assertEqual(len({item["id"] for item in events}), 3)
        self.assertEqual(changed, ["MSFT"])


if __name__ == "__main__":
    unittest.main()
