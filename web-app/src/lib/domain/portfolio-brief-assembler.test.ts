import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "./investment-brief";
import type { Thesis } from "./thesis";
import { assemblePortfolioBrief, type PortfolioBriefAssemblerInput } from "./portfolio-brief-assembler";
import { parseInvestmentBrief } from "./investment-brief";

const profile = { targetWeightPct: 40, softMaxWeightPct: 60, hardMaxWeightPct: 80 };
const thesis = (symbol: string, updatedAt = "2026-12-15T12:00:00Z") => ({ symbol, updatedAt, tradeLevels: [] }) as unknown as Thesis;
const event: NormalizedEvent = {
  id: "public-event-1", symbol: "AAA", type: "earnings", date: "2026-12-16",
  observedAt: "2026-12-16T09:00:00Z", title: "Results", importance: "medium",
  sourceCount: 1, sourceRefs: ["data/company/AAA.json"], summary: "Public results.",
};

function fixture(): PortfolioBriefAssemblerInput {
  return {
    id: "brief-1", generatedAt: "2026-12-16T18:00:00Z",
    period: { from: "2026-12-15", to: "2026-12-16" },
    positions: [
      { symbol: "AAA", quantity: 1, avgPrice: 100, currency: "USD" },
      { symbol: "BBB", quantity: 1, avgPrice: 100, currency: "USD" },
    ],
    theses: { AAA: thesis("AAA"), BBB: thesis("BBB") },
    configs: {
      AAA: { policy: "core-long", riskProfile: profile, thesisState: "intact", valuationState: "fair", opportunityCostState: "low" },
      BBB: { policy: "active-conviction", riskProfile: profile, thesisState: "intact", valuationState: "fair", opportunityCostState: "low" },
    },
    quotes: {
      AAA: { symbol: "AAA", lastClose: 100, currency: "USD", dayDelta: null, asOf: "2026-12-16" },
      BBB: { symbol: "BBB", lastClose: 100, currency: "USD", dayDelta: null, asOf: "2026-12-16" },
    },
    previousPrices: { AAA: 99, BBB: 99 },
    publicEvents: [event], publicSymbols: new Set(["AAA", "BBB"]),
  };
}

describe("browser-local portfolio brief assembler", () => {
  it("assesses changed holdings and carries locally verified unchanged states with stable event references", () => {
    const first = assemblePortfolioBrief(fixture());
    const input = fixture();
    input.id = "brief-2";
    input.generatedAt = "2026-12-17T18:00:00Z";
    input.period = { from: "2026-12-16", to: "2026-12-17" };
    input.priorBrief = first;
    input.locallyUnchangedSymbols = new Set(["AAA", "BBB"]);
    input.theses = { ...input.theses, BBB: thesis("BBB", "2026-12-17T10:00:00Z") };
    const second = assemblePortfolioBrief(input);
    expect(second.noMaterialChange).toEqual([{ kind: "ticker", id: "AAA" }]);
    expect(second.portfolioChanges).toEqual([{ kind: "ticker", id: "BBB" }]);
    expect(second.tickers[0]).toEqual(first.tickers[0]);
    expect(second.events).toEqual([event]);
    expect(second.tickers[0].eventIds).toEqual([event.id]);
    expect(second.worthKnowing).toEqual([]);
    expect(parseInvestmentBrief(second)).toEqual(second);
    expect(first).toEqual(assemblePortfolioBrief(fixture()));
  });

  it("reassesses for a new public event even with a local unchanged hint", () => {
    const input = fixture();
    const first = assemblePortfolioBrief({ ...input, publicEvents: [] });
    const second = assemblePortfolioBrief({ ...input, id: "brief-2", priorBrief: first,
      locallyUnchangedSymbols: new Set(["AAA", "BBB"]) });
    expect(second.portfolioChanges).toContainEqual({ kind: "ticker", id: "AAA" });
    expect(second.worthKnowing).toEqual([{ kind: "event", id: event.id }]);
    const revised = assemblePortfolioBrief({ ...input, id: "brief-3", priorBrief: second,
      locallyUnchangedSymbols: new Set(["AAA", "BBB"]),
      publicEvents: [{ ...event, summary: "Revised public results." }] });
    expect(revised.portfolioChanges).toContainEqual({ kind: "ticker", id: "AAA" });
    expect(revised.tickers[0].eventIds).toEqual([event.id]);
  });

  it("reviews missing evidence and refuses partial or mixed-currency weights", () => {
    const input = fixture();
    input.theses = { BBB: input.theses.BBB };
    input.quotes = { BBB: { ...input.quotes.BBB, currency: "EUR" } };
    input.previousPrices = {};
    input.configs = { ...input.configs, AAA: { policy: "core-long" } };
    const brief = assemblePortfolioBrief(input);
    expect(brief.tickers.every((ticker) => ticker.signal.kind === "review" && ticker.signal.driver === "uncertainty")).toBe(true);
    expect(brief.tickers.every((ticker) => ticker.positionSizeState === "uncertain")).toBe(true);
    expect(brief.portfolioSummary.attention).toBe("uncertain");
    expect(() => assemblePortfolioBrief({ ...fixture(), configs: { BBB: fixture().configs.BBB } })).toThrow(/policy required/);
  });

  it("uses explicit policy and employer risk limits without an automatic trade", () => {
    const input = fixture();
    input.configs = { ...input.configs,
      AAA: { policy: "employee-stock", employeeStockRiskProfile: { targetWeightPct: 5, softMaxWeightPct: 10, hardMaxWeightPct: 20 },
        thesisState: "intact", valuationState: "fair", opportunityCostState: "low" },
    };
    const brief = assemblePortfolioBrief(input);
    expect(brief.tickers[0].signal).toMatchObject({ kind: "trim-review", driver: "risk-management" });
    expect(brief.tickers[0].positionSizeState).toBe("oversized");
    const missingEmployerProfile = assemblePortfolioBrief({ ...input, configs: { ...input.configs,
      AAA: { ...input.configs.AAA!, employeeStockRiskProfile: undefined, riskProfile: profile } } });
    expect(missingEmployerProfile.tickers[0].signal).toMatchObject({ kind: "review", driver: "uncertainty" });
    expect(brief.tickers.every((ticker) => !["trim", "sell"].includes(ticker.signal.kind))).toBe(true);
  });

  it("applies a configured price-move review only to policies that use it", () => {
    const input = fixture();
    input.previousPrices = { AAA: 80, BBB: 80 };
    input.configs = {
      AAA: { ...input.configs.AAA!, priceMoveReviewPct: 20 },
      BBB: { ...input.configs.BBB!, priceMoveReviewPct: 20 },
    };
    const brief = assemblePortfolioBrief(input);
    expect(brief.tickers.find((ticker) => ticker.symbol === "AAA")?.signal.kind).toBe("hold");
    expect(brief.tickers.find((ticker) => ticker.symbol === "BBB")?.signal.kind).toBe("review");
  });

  it("keeps prior history unchanged when validation fails", () => {
    const prior = assemblePortfolioBrief(fixture());
    const snapshot = structuredClone(prior);
    const input = fixture();
    input.priorBrief = prior;
    input.publicEvents = [{ ...event, quantity: 100 }];
    expect(() => assemblePortfolioBrief(input)).toThrow(/unknown field/);
    expect(prior).toEqual(snapshot);
    expect(() => assemblePortfolioBrief({ ...fixture(), priorBrief: { ...prior, schema: "invalid" } as never })).toThrow(/schema/);
    expect(prior).toEqual(snapshot);
  });

  it("emits only brief-contract fields and no private position values or thesis text", () => {
    const input = fixture();
    input.theses = { ...input.theses, AAA: { ...input.theses.AAA!, coreDrivers: ["PRIVATE_THESIS_TEXT"] } };
    const brief = assemblePortfolioBrief(input);
    const serialized = JSON.stringify(brief);
    expect(serialized).not.toContain("PRIVATE_THESIS_TEXT");
    expect(serialized).not.toContain("quantity");
    expect(serialized).not.toContain("weightPct");
    expect(serialized).not.toContain("riskProfile");
    expect(Object.keys(brief.tickers[0])).toEqual([
      "symbol", "policy", "thesisState", "valuationState", "positionSizeState", "opportunityCostState",
      "signal", "thesisDrivers", "riskDrivers", "eventIds",
    ]);
  });
});
