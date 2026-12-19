import { HOLDING_POLICIES, INVESTMENT_BRIEF_SCHEMA, parseInvestmentBrief, parsePublicMarketEvents } from "./investment-brief";
import type {
  HoldingPolicy, InvestmentBriefV1, NormalizedEvent, OpportunityCostState, RiskProfile,
  ThesisState, TickerAssessment, ValuationState,
} from "./investment-brief";
import type { PortfolioPosition } from "./portfolio";
import { generatePreliminaryDecision, validateRiskProfile } from "./portfolio-decision";
import type { QuoteSnapshotMap } from "./quote-data";
import type { Thesis } from "./thesis";

/** All personalized inputs and the returned brief must stay in the browser. */
export interface HoldingBriefConfig {
  policy: HoldingPolicy;
  riskProfile?: RiskProfile;
  employeeStockRiskProfile?: RiskProfile;
  /** These are user-reviewed assessments, never inferred from public headlines. */
  thesisState?: ThesisState;
  valuationState?: ValuationState;
  opportunityCostState?: OpportunityCostState;
  profitReviewLevelsPct?: readonly number[];
  priceMoveReviewPct?: number;
}

export interface PortfolioBriefAssemblerInput {
  id: string;
  generatedAt: string;
  period: { from: string; to: string };
  positions: readonly PortfolioPosition[];
  theses: Readonly<Record<string, Thesis | undefined>>;
  configs: Readonly<Record<string, HoldingBriefConfig | undefined>>;
  quotes: QuoteSnapshotMap;
  /** Previous public closes, kept locally for crossing and gain comparisons. */
  previousPrices: Readonly<Record<string, number | undefined>>;
  publicEvents: unknown;
  publicSymbols: ReadonlySet<string>;
  priorBrief?: InvestmentBriefV1;
  /** Caller has compared local position/config inputs with its previous snapshot. */
  locallyUnchangedSymbols?: ReadonlySet<string>;
}

function validPrice(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function validatePosition(position: PortfolioPosition): void {
  if (!position.symbol.trim() || !Number.isFinite(position.quantity) || position.quantity <= 0 ||
      !Number.isFinite(position.avgPrice) || position.avgPrice < 0) {
    throw new RangeError(`Invalid portfolio position: ${position.symbol}`);
  }
}

/** No mixed-currency total or partial-coverage denominator is used for weights. */
function portfolioWeights(positions: readonly PortfolioPosition[], quotes: QuoteSnapshotMap): Map<string, number> {
  const values = new Map<string, number>();
  const currencies = new Set<string>();
  for (const position of positions) {
    const quote = quotes[position.symbol];
    if (!quote || quote.symbol !== position.symbol || !validPrice(quote.lastClose) ||
        !quote.currency || (position.currency && position.currency !== quote.currency)) return new Map();
    const value = position.quantity * quote.lastClose;
    if (!Number.isFinite(value)) return new Map();
    values.set(position.symbol, value);
    currencies.add(quote.currency);
  }
  if (currencies.size !== 1) return new Map();
  const total = [...values.values()].reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(total) || total <= 0) return new Map();
  return new Map([...values].map(([symbol, value]) => [symbol, value / total * 100]));
}

function assess(
  position: PortfolioPosition,
  config: HoldingBriefConfig,
  thesis: Thesis | undefined,
  quote: QuoteSnapshotMap[string] | undefined,
  previousPrice: number | undefined,
  weightPct: number | undefined,
  events: readonly NormalizedEvent[],
): TickerAssessment {
  const currentPrice = quote?.symbol === position.symbol && validPrice(quote.lastClose) ? quote.lastClose : undefined;
  const priorPrice = validPrice(previousPrice) ? previousPrice : undefined;
  const hasThesis = thesis?.symbol === position.symbol;
  const missing = [
    !hasThesis && "thesis", !currentPrice && "quote", !priorPrice && "prior quote",
    weightPct === undefined && "portfolio valuation", !config.valuationState || config.valuationState === "uncertain" ? "valuation" : false,
    !config.thesisState || config.thesisState === "uncertain" ? "thesis assessment" : false,
    !config.opportunityCostState || config.opportunityCostState === "uncertain" ? "opportunity assessment" : false,
    !(config.policy === "employee-stock" ? config.employeeStockRiskProfile : config.riskProfile) && "risk profile",
  ].filter((value): value is string => typeof value === "string");
  const gain = (price: number | undefined) => price !== undefined && position.avgPrice > 0
    ? (price / position.avgPrice - 1) * 100 : undefined;
  const decision = generatePreliminaryDecision({
    policy: config.policy, riskProfile: config.riskProfile,
    employeeStockRiskProfile: config.employeeStockRiskProfile, weightPct,
    thesis: hasThesis ? thesis : undefined,
    thesisState: hasThesis ? config.thesisState : "uncertain",
    valuationState: config.valuationState, opportunityCostState: config.opportunityCostState,
    previousPrice: priorPrice, currentPrice,
    previousGainPct: gain(priorPrice), currentGainPct: gain(currentPrice),
    profitReviewLevelsPct: config.profitReviewLevelsPct, priceMoveReviewPct: config.priceMoveReviewPct,
  });
  // A trigger cannot turn incomplete evidence into an executable recommendation.
  const signal = missing.length ? {
    kind: "review" as const, driver: "uncertainty" as const,
    explanation: `Review incomplete evidence: ${missing.join(", ")}.`,
  } : decision.signal;
  return {
    symbol: position.symbol, policy: config.policy,
    thesisState: hasThesis ? config.thesisState ?? "uncertain" : "uncertain",
    valuationState: config.valuationState ?? "uncertain",
    positionSizeState: decision.positionSizeState,
    opportunityCostState: config.opportunityCostState ?? "uncertain",
    signal,
    thesisDrivers: hasThesis && config.thesisState && config.thesisState !== "uncertain"
      ? [`Locally assessed thesis: ${config.thesisState}.`] : [],
    riskDrivers: signal.driver === "risk-management" || signal.driver === "uncertainty" ? [signal.explanation] : [],
    eventIds: events.map((event) => event.id),
  };
}

export function assemblePortfolioBrief(input: PortfolioBriefAssemblerInput): InvestmentBriefV1 {
  const prior = input.priorBrief && parseInvestmentBrief(input.priorBrief);
  const publicEvents = parsePublicMarketEvents(input.publicEvents, input.publicSymbols);
  const positions = [...input.positions].sort((a, b) => a.symbol.localeCompare(b.symbol));
  const symbols = new Set<string>();
  for (const position of positions) {
    validatePosition(position);
    if (symbols.has(position.symbol)) throw new RangeError(`Duplicate position: ${position.symbol}`);
    symbols.add(position.symbol);
    const config = input.configs[position.symbol];
    if (!config?.policy || !HOLDING_POLICIES.includes(config.policy)) {
      throw new RangeError(`Explicit valid holding policy required: ${position.symbol}`);
    }
    if (config.riskProfile) validateRiskProfile(config.riskProfile);
    if (config.employeeStockRiskProfile) validateRiskProfile(config.employeeStockRiskProfile);
  }
  const weights = portfolioWeights(positions, input.quotes);
  const priorTickers = new Map(prior?.tickers.map((item) => [item.symbol, item]));
  const priorEvents = new Map(prior?.events.map((item) => [item.id, item]));
  const includedEvents = new Map<string, NormalizedEvent>();
  const tickers: TickerAssessment[] = [];
  const changed: string[] = [];
  const unchanged: string[] = [];
  const newEventIds: string[] = [];
  for (const position of positions) {
    const symbol = position.symbol;
    const config = input.configs[symbol]!;
    const thesis = input.theses[symbol];
    const quote = input.quotes[symbol];
    const events = publicEvents.filter((event) => event.symbol === symbol);
    const priorTicker = priorTickers.get(symbol);
    const freshEvents = events.filter((event) => {
      const previous = priorEvents.get(event.id);
      return !previous || JSON.stringify(previous) !== JSON.stringify(event);
    });
    const canCarry = !!prior && !!priorTicker && input.locallyUnchangedSymbols?.has(symbol) &&
      thesis?.symbol === symbol && quote?.symbol === symbol && validPrice(quote.lastClose) &&
      validPrice(input.previousPrices[symbol]) && weights.has(symbol) &&
      !!(config.policy === "employee-stock" ? config.employeeStockRiskProfile : config.riskProfile) &&
      !!config.valuationState && config.valuationState !== "uncertain" &&
      !!config.thesisState && config.thesisState !== "uncertain" &&
      !!config.opportunityCostState && config.opportunityCostState !== "uncertain" &&
      priorTicker.policy === config.policy && freshEvents.length === 0 &&
      Number.isFinite(Date.parse(thesis.updatedAt)) && Date.parse(thesis.updatedAt) <= Date.parse(prior.generatedAt) &&
      Number.isFinite(Date.parse(quote.asOf)) && quote.asOf <= prior.generatedAt.slice(0, 10);
    if (canCarry) {
      tickers.push({ ...priorTicker, signal: { ...priorTicker.signal }, thesisDrivers: [...priorTicker.thesisDrivers],
        riskDrivers: [...priorTicker.riskDrivers], eventIds: [...priorTicker.eventIds] });
      for (const id of priorTicker.eventIds) includedEvents.set(id, priorEvents.get(id)!);
      unchanged.push(symbol);
    } else {
      const ticker = assess(position, config, thesis, quote, input.previousPrices[symbol], weights.get(symbol), events);
      tickers.push(ticker);
      for (const event of events) includedEvents.set(event.id, event);
      changed.push(symbol);
      newEventIds.push(...freshEvents.map((event) => event.id));
    }
  }
  const attention = tickers.some((ticker) => ticker.signal.driver === "uncertainty") ? "uncertain"
    : tickers.some((ticker) => ticker.signal.kind === "sell-review") ? "urgent"
    : tickers.some((ticker) => ticker.signal.kind !== "hold") ? "elevated" : "normal";
  const brief: InvestmentBriefV1 = {
    schema: INVESTMENT_BRIEF_SCHEMA, id: input.id, generatedAt: input.generatedAt, period: input.period,
    portfolioSummary: {
      attention, headline: `${changed.length} holdings assessed; ${unchanged.length} unchanged.`,
      keyRisks: tickers.filter((ticker) => ticker.signal.kind.endsWith("review"))
        .map((ticker) => `${ticker.symbol}: ${ticker.signal.explanation}`),
      keyOpportunities: tickers.filter((ticker) => ticker.signal.kind === "add")
        .map((ticker) => `${ticker.symbol}: ${ticker.signal.explanation}`),
    },
    tickers, events: [...includedEvents.values()].sort((a, b) => a.id.localeCompare(b.id)),
    needsAttention: tickers.filter((ticker) => ticker.signal.kind.endsWith("review"))
      .map((ticker) => ({ kind: "ticker", id: ticker.symbol })),
    portfolioChanges: changed.map((id) => ({ kind: "ticker", id })),
    worthKnowing: [...new Set(newEventIds)].sort().map((id) => ({ kind: "event", id })),
    noMaterialChange: unchanged.map((id) => ({ kind: "ticker", id })),
  };
  return parseInvestmentBrief(brief);
}
