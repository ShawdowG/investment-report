import { beforeEach, describe, expect, it } from "vitest";
import { BRIEF_HISTORY_KEY, loadBriefHistory, saveBrief } from "./brief-history-store";
import { syntheticBrief } from "./fixtures/synthetic-brief";

beforeEach(() => localStorage.clear());

describe("brief history", () => {
  it("selects latest deterministically and replaces the same ID", () => {
    saveBrief(syntheticBrief("z", "2026-12-15T12:00:00Z"));
    saveBrief(syntheticBrief("a", "2026-12-15T12:00:00Z"));
    saveBrief(syntheticBrief("old", "2026-12-14T12:00:00Z"));
    saveBrief(syntheticBrief("offset", "2026-12-15T14:00:00+01:00"));
    expect(loadBriefHistory()).toMatchObject({ ok: true, briefs: [{ id: "offset" }, { id: "a" }, { id: "z" }, { id: "old" }] });
    saveBrief({ ...syntheticBrief("old", "2026-12-16T12:00:00Z"), portfolioSummary: { ...syntheticBrief("old", "2026-12-16T12:00:00Z").portfolioSummary, headline: "Changed" } });
    expect(loadBriefHistory()).toMatchObject({ ok: true, briefs: [{ id: "old" }, { id: "offset" }, { id: "a" }, { id: "z" }] });
  });

  it("rejects unsupported versions and preserves corrupt history", () => {
    expect(() => saveBrief({ ...syntheticBrief("wrong", "2026-12-15T12:00:00Z"), schema: "investment-brief-v9" })).toThrow("unsupported schema version");
    localStorage.setItem(BRIEF_HISTORY_KEY, "bad-json");
    expect(loadBriefHistory()).toMatchObject({ ok: false });
    expect(() => saveBrief(syntheticBrief("safe", "2026-12-15T12:00:00Z"))).toThrow("Cannot save");
    expect(localStorage.getItem(BRIEF_HISTORY_KEY)).toBe("bad-json");
  });
});
