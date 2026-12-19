import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BriefDetail } from "./briefs-client";
import { syntheticBrief } from "@/lib/storage/fixtures/synthetic-brief";

describe("structured brief view", () => {
  it("renders all four sections, ticker reasons, and historical comparison offline", () => {
    const older = syntheticBrief("old", "2026-12-14T12:00:00Z");
    const latest = { ...syntheticBrief("latest", "2026-12-15T12:00:00Z"), tickers: [
      { ...older.tickers[0], signal: { ...older.tickers[0].signal, kind: "hold" as const } },
      { ...older.tickers[0], symbol: "NEW" },
    ] };
    const html = renderToStaticMarkup(<BriefDetail brief={older} latest={latest} />);
    for (const title of ["Needs attention", "Portfolio changes", "Worth knowing", "No material change", "Ticker assessments", "Compared with latest"]) {
      expect(html).toContain(title);
    }
    expect(html).toContain("Check the new guidance.");
    expect(html).toContain("Margins may narrow");
    expect(html).toContain("ACME updates guidance");
    expect(html).toContain("review → hold");
    expect(html).toContain("NEW: not in historical brief → review");
  });
});
