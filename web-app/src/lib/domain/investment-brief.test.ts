import { describe, expect, it } from "vitest";
import { parseInvestmentBrief, parsePublicMarketEvents } from "./investment-brief";

const brief = {
  schema: "investment-brief-v1",
  id: "brief_1",
  generatedAt: "2026-12-16T16:30:00+01:00",
  period: { from: "2026-12-15", to: "2026-12-16" },
  portfolioSummary: { attention: "normal", headline: "No major change", keyRisks: [], keyOpportunities: [] },
  tickers: [{
    symbol: "ABC", policy: "core-long", thesisState: "intact", valuationState: "fair",
    positionSizeState: "normal", opportunityCostState: "low",
    signal: { kind: "hold", explanation: "No review trigger.", driver: "both" },
    thesisDrivers: ["Evidence remains intact."], riskDrivers: [], eventIds: ["evt_1"],
  }],
  events: [{ id: "evt_1", symbol: "ABC", type: "earnings", date: "2026-12-16", observedAt: "2026-12-16T16:30:00Z", title: "Results", importance: "medium", sourceCount: 1, sourceRefs: ["data/company/ABC.json"], summary: "Results published." }],
  needsAttention: [], portfolioChanges: [{ kind: "ticker", id: "ABC" }],
  worthKnowing: [{ kind: "event", id: "evt_1" }], noMaterialChange: [],
};

describe("investment-brief-v1 validation", () => {
  it("accepts a fully linked brief", () => {
    expect(parseInvestmentBrief(brief).tickers[0].signal.kind).toBe("hold");
  });

  it("rejects unknown versions, nested values, dangling references, and private quantities", () => {
    expect(() => parseInvestmentBrief({ ...brief, schema: "investment-brief-v2" })).toThrow(/schema/);
    expect(() => parseInvestmentBrief({ ...brief, tickers: [{ ...brief.tickers[0], signal: { ...brief.tickers[0].signal, kind: "buy-now" } }] })).toThrow(/signal.kind/);
    expect(() => parseInvestmentBrief({ ...brief, worthKnowing: [{ kind: "event", id: "missing" }] })).toThrow(/unknown reference/);
    expect(() => parseInvestmentBrief({ ...brief, tickers: [{ ...brief.tickers[0], quantity: 100 }] })).toThrow(/unknown field/);
  });

  it("allows only sourced events for the configured public universe", () => {
    const [event] = brief.events;
    expect(parsePublicMarketEvents([event], new Set(["ABC"]))).toEqual([event]);
    expect(() => parsePublicMarketEvents([event], new Set(["XYZ"]))).toThrow(/public universe/);
    expect(() => parsePublicMarketEvents([{ ...event, quantity: 10 }], new Set(["ABC"]))).toThrow(/unknown field/);
    expect(() => parsePublicMarketEvents([{ ...event, sourceRefs: [] }], new Set(["ABC"]))).toThrow(/sourceRefs/);
    expect(() => parsePublicMarketEvents([{ ...event, observedAt: "bad" }], new Set(["ABC"]))).toThrow(/observedAt/);
    expect(() => parsePublicMarketEvents([event, event], new Set(["ABC"]))).toThrow(/duplicate event id/);
  });
});
