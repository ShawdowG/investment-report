import { beforeEach, describe, expect, it } from "vitest";
import { generateLocalBrief } from "./generate-local-brief";
import { BRIEF_HISTORY_KEY, loadBriefHistory } from "@/lib/storage/brief-history-store";
import { BRIEF_SNAPSHOT_KEY, loadBriefSnapshot, saveHoldingConfig } from "@/lib/storage/brief-generation-store";
import { DATASET_REGISTRY } from "@/lib/storage/registry";
import type { LocalBriefSources } from "./generate-local-brief";

const config = { policy: "core-long", riskProfile: { targetWeightPct: 40, softMaxWeightPct: 80, hardMaxWeightPct: 100 }, thesisState: "intact", valuationState: "fair", opportunityCostState: "low" };
const quote = { symbol: "ACME", lastClose: 100, currency: "USD", dayDelta: null, asOf: "2026-12-16" };
const event = { id: "public-1", symbol: "ACME", type: "earnings", date: "2026-12-16", observedAt: "2026-12-16T09:00:00Z", title: "Results", importance: "medium", sourceCount: 1, sourceRefs: ["data/company/ACME.json"], summary: "Public results." };
function sources(id: string, generatedAt: string): LocalBriefSources {
  return { id, generatedAt, quotes: { ACME: quote }, publicSymbols: ["ACME"], publicEvents: [event], eventError: null };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(DATASET_REGISTRY.portfolioTransactions.key, JSON.stringify([{ id: "buy", type: "buy", symbol: "ACME", quantity: 2, price: 80, currency: "USD", date: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" }]));
  localStorage.setItem(DATASET_REGISTRY.theses.key, JSON.stringify({ ACME: { symbol: "ACME", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-12-15T00:00:00Z", thesisPoints: ["Private plan"] } }));
});

describe("browser-local brief generation", () => {
  it("requires explicit policy and preserves history when input validation fails", () => {
    expect(() => generateLocalBrief(sources("one", "2026-12-16T18:00:00Z"))).toThrow(/policy/);
    expect(loadBriefHistory()).toMatchObject({ ok: true, briefs: [] });
    expect(localStorage.getItem(BRIEF_SNAPSHOT_KEY)).toBeNull();
  });

  it("uses prior local quotes and verified input snapshots for history comparison", () => {
    saveHoldingConfig("ACME", config);
    const first = generateLocalBrief(sources("one", "2026-12-16T18:00:00Z"));
    expect(first.tickers[0].signal.driver).toBe("uncertainty");
    expect(first.needsAttention).toEqual([{ kind: "ticker", id: "ACME" }]);
    const second = generateLocalBrief(sources("two", "2026-12-17T18:00:00Z"));
    expect(second.portfolioChanges).toEqual([{ kind: "ticker", id: "ACME" }]);
    expect(second.tickers[0].signal.driver).not.toBe("uncertainty");
    const third = generateLocalBrief(sources("three", "2026-12-18T18:00:00Z"));
    expect(third.noMaterialChange).toEqual([{ kind: "ticker", id: "ACME" }]);
    expect(third.portfolioChanges).toEqual([]);
    expect(loadBriefHistory()).toMatchObject({ ok: true, briefs: [{ id: "three" }, { id: "two" }, { id: "one" }] });
    expect(loadBriefSnapshot()?.briefId).toBe("three");
  });

  it("turns missing public events into a review and rejects malformed events before any save", () => {
    saveHoldingConfig("ACME", config);
    const failure = generateLocalBrief({ ...sources("review", "2026-12-16T18:00:00Z"), publicEvents: [], eventError: "Events unavailable" });
    expect(failure.tickers[0].signal.driver).toBe("uncertainty");
    const historyBefore = localStorage.getItem(BRIEF_HISTORY_KEY);
    const snapshotBefore = localStorage.getItem(BRIEF_SNAPSHOT_KEY);
    expect(() => generateLocalBrief({ ...sources("bad", "2026-12-17T18:00:00Z"), publicEvents: [{ ...event, quantity: 2 }] })).toThrow(/unknown field/);
    expect(localStorage.getItem(BRIEF_HISTORY_KEY)).toBe(historyBefore);
    expect(localStorage.getItem(BRIEF_SNAPSHOT_KEY)).toBe(snapshotBefore);
  });
});
