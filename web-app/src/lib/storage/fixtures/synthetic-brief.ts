import { INVESTMENT_BRIEF_SCHEMA, type InvestmentBriefV1 } from "@/lib/domain/investment-brief";

export function syntheticBrief(id: string, generatedAt: string): InvestmentBriefV1 {
  return {
    schema: INVESTMENT_BRIEF_SCHEMA, id, generatedAt,
    period: { from: "2026-12-01", to: "2026-12-15" },
    portfolioSummary: { attention: "elevated", headline: "Review the synthetic portfolio", keyRisks: ["Concentration"], keyOpportunities: ["Product demand"] },
    tickers: [{ symbol: "ACME", policy: "core-long", thesisState: "intact", valuationState: "fair", positionSizeState: "normal", opportunityCostState: "low", signal: { kind: "review", explanation: "Check the new guidance.", driver: "thesis" }, thesisDrivers: ["Demand remains firm"], riskDrivers: ["Margins may narrow"], eventIds: ["event-1"] }],
    events: [{ id: "event-1", symbol: "ACME", type: "guidance", date: "2026-12-12", observedAt: "2026-12-12T12:00:00Z", title: "ACME updates guidance", importance: "high", sourceCount: 1, sourceRefs: ["https://example.com/acme-guidance"], summary: "The synthetic company changed its outlook." }],
    needsAttention: [{ kind: "ticker", id: "ACME" }],
    portfolioChanges: [{ kind: "event", id: "event-1" }],
    worthKnowing: [{ kind: "event", id: "event-1" }],
    noMaterialChange: [{ kind: "ticker", id: "ACME" }],
  };
}
