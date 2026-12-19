import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("check_artifacts", Path(__file__).with_name("check-public-artifacts.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ArtifactPrivacyTests(unittest.TestCase):
    def test_generated_json_html_and_canaries(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            artifact = root / "public.json"
            artifact.write_text(json.dumps([{"symbol": "MSFT", "title": "Public results"}]))
            module.scan(root)
            artifact.write_text(json.dumps([{"symbol": "MSFT", "riskProfile": {"hardMaxWeightPct": 20}}]))
            with self.assertRaisesRegex(ValueError, "private dataset key"):
                module.scan(root)
            artifact.write_text("[]")
            html = root / "index.html"
            html.write_text('<script type="application/json">{"holdings":[]}</script>')
            with self.assertRaisesRegex(ValueError, "private dataset key"):
                module.scan(root)
            html.write_text("PRIVATE_PORTFOLIO_FIXTURE_CANARY")
            with self.assertRaisesRegex(ValueError, "fixture canary"):
                module.scan(root)
            html.write_text("<main>Public market data</main>")
            bundle = root / "app.js"
            bundle.write_text('const schema = {"holdings": []};')
            module.scan(root)  # app code can name browser-local keys without publishing values
            bundle.write_text("PAPERCLIP_PRIVATE_FIXTURE_CANARY")
            with self.assertRaisesRegex(ValueError, "fixture canary"):
                module.scan(root)


if __name__ == "__main__":
    unittest.main()
