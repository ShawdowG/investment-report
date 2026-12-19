/** Browser-local, versioned decision brief. Never publish an instance containing holdings. */
export const INVESTMENT_BRIEF_SCHEMA = "investment-brief-v1" as const;

export const HOLDING_POLICIES = ["core-long", "active-conviction", "employee-stock", "speculative", "yolo"] as const;
export type HoldingPolicy = (typeof HOLDING_POLICIES)[number];
export const THESIS_STATES = ["strong", "intact", "weakening", "broken", "uncertain"] as const;
export type ThesisState = (typeof THESIS_STATES)[number];
export const VALUATION_STATES = ["attractive", "fair", "expensive", "extreme", "uncertain"] as const;
export type ValuationState = (typeof VALUATION_STATES)[number];
export const POSITION_SIZE_STATES = ["small", "normal", "elevated", "oversized", "uncertain"] as const;
export type PositionSizeState = (typeof POSITION_SIZE_STATES)[number];
export const OPPORTUNITY_COST_STATES = ["low", "medium", "high", "uncertain"] as const;
export type OpportunityCostState = (typeof OPPORTUNITY_COST_STATES)[number];
export const DECISION_SIGNALS = ["add", "hold", "review", "trim-review", "trim", "sell-review", "sell"] as const;
export type DecisionSignalKind = (typeof DECISION_SIGNALS)[number];
export const EVENT_TYPES = [
  "earnings", "guidance", "analyst-change", "valuation-change", "price-move", "contract",
  "acquisition", "product-launch", "regulation", "litigation", "management-change",
  "competition", "macro", "capital-allocation", "dividend", "buyback", "financing", "other",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface RiskProfile {
  targetWeightPct: number;
  softMaxWeightPct: number;
  hardMaxWeightPct: number;
}

export interface NormalizedEvent {
  id: string;
  symbol: string;
  type: EventType;
  date: string;
  /** Stable first-observed time, retained when the public event ledger is regenerated. */
  observedAt: string;
  title: string;
  importance: "low" | "medium" | "high";
  sourceCount: number;
  /** Public source URLs or paths to public market-data artifacts. */
  sourceRefs: string[];
  summary: string;
}

export interface DecisionSignal {
  kind: DecisionSignalKind;
  explanation: string;
  driver: "thesis" | "risk-management" | "both" | "uncertainty";
}

export interface TickerAssessment {
  symbol: string;
  policy: HoldingPolicy;
  thesisState: ThesisState;
  valuationState: ValuationState;
  positionSizeState: PositionSizeState;
  opportunityCostState: OpportunityCostState;
  signal: DecisionSignal;
  thesisDrivers: string[];
  riskDrivers: string[];
  eventIds: string[];
}

export interface BriefSectionReference {
  kind: "ticker" | "event";
  id: string;
}

export interface InvestmentBriefV1 {
  schema: typeof INVESTMENT_BRIEF_SCHEMA;
  id: string;
  generatedAt: string;
  period: { from: string; to: string };
  portfolioSummary: {
    attention: "normal" | "elevated" | "urgent" | "uncertain";
    headline: string;
    keyRisks: string[];
    keyOpportunities: string[];
  };
  tickers: TickerAssessment[];
  events: NormalizedEvent[];
  needsAttention: BriefSectionReference[];
  portfolioChanges: BriefSectionReference[];
  worthKnowing: BriefSectionReference[];
  noMaterialChange: BriefSectionReference[];
}

export class InvestmentBriefValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvestmentBriefValidationError";
  }
}

function fail(path: string, message: string): never {
  throw new InvestmentBriefValidationError(`${path}: ${message}`);
}

function object(value: unknown, path: string, keys: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(path, "expected object");
  const result = value as Record<string, unknown>;
  for (const key of Object.keys(result)) if (!keys.includes(key)) fail(`${path}.${key}`, "unknown field");
  return result;
}

function string(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) fail(path, "expected nonempty string");
  return value;
}

function oneOf<T extends string>(value: unknown, path: string, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T)) fail(path, "invalid value");
  return value as T;
}

function array<T>(value: unknown, path: string, parse: (item: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) fail(path, "expected array");
  return value.map((item, index) => parse(item, `${path}[${index}]`));
}

function strings(value: unknown, path: string): string[] {
  return array(value, path, string);
}

function date(value: unknown, path: string): string {
  const result = string(value, path);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || Number.isNaN(Date.parse(`${result}T00:00:00Z`)) || new Date(`${result}T00:00:00Z`).toISOString().slice(0, 10) !== result) fail(path, "invalid date");
  return result;
}

function timestamp(value: unknown, path: string): string {
  const result = string(value, path);
  if (Number.isNaN(Date.parse(result)) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(result)) fail(path, "invalid timestamp");
  return result;
}

function event(value: unknown, path: string): NormalizedEvent {
  const v = object(value, path, ["id", "symbol", "type", "date", "observedAt", "title", "importance", "sourceCount", "sourceRefs", "summary"]);
  if (typeof v.sourceCount !== "number" || !Number.isSafeInteger(v.sourceCount) || v.sourceCount < 1) fail(`${path}.sourceCount`, "expected positive integer");
  const sourceRefs = strings(v.sourceRefs, `${path}.sourceRefs`);
  if (!sourceRefs.length) fail(`${path}.sourceRefs`, "expected public source reference");
  return {
    id: string(v.id, `${path}.id`), symbol: string(v.symbol, `${path}.symbol`),
    type: oneOf(v.type, `${path}.type`, EVENT_TYPES), date: date(v.date, `${path}.date`),
    observedAt: timestamp(v.observedAt, `${path}.observedAt`),
    title: string(v.title, `${path}.title`), importance: oneOf(v.importance, `${path}.importance`, ["low", "medium", "high"]),
    sourceCount: v.sourceCount as number, sourceRefs, summary: string(v.summary, `${path}.summary`),
  };
}

/** Validate a public artifact before the browser combines it with local data. */
export function parsePublicMarketEvents(value: unknown, publicSymbols: ReadonlySet<string>): NormalizedEvent[] {
  const events = array(value, "events", event);
  const ids = new Set<string>();
  for (const item of events) {
    if (!publicSymbols.has(item.symbol)) fail(`events.${item.id}.symbol`, "symbol outside public universe");
    if (ids.has(item.id)) fail(`events.${item.id}`, "duplicate event id");
    ids.add(item.id);
  }
  return events;
}

function assessment(value: unknown, path: string): TickerAssessment {
  const v = object(value, path, ["symbol", "policy", "thesisState", "valuationState", "positionSizeState", "opportunityCostState", "signal", "thesisDrivers", "riskDrivers", "eventIds"]);
  const s = object(v.signal, `${path}.signal`, ["kind", "explanation", "driver"]);
  return {
    symbol: string(v.symbol, `${path}.symbol`), policy: oneOf(v.policy, `${path}.policy`, HOLDING_POLICIES),
    thesisState: oneOf(v.thesisState, `${path}.thesisState`, THESIS_STATES),
    valuationState: oneOf(v.valuationState, `${path}.valuationState`, VALUATION_STATES),
    positionSizeState: oneOf(v.positionSizeState, `${path}.positionSizeState`, POSITION_SIZE_STATES),
    opportunityCostState: oneOf(v.opportunityCostState, `${path}.opportunityCostState`, OPPORTUNITY_COST_STATES),
    signal: {
      kind: oneOf(s.kind, `${path}.signal.kind`, DECISION_SIGNALS),
      explanation: string(s.explanation, `${path}.signal.explanation`),
      driver: oneOf(s.driver, `${path}.signal.driver`, ["thesis", "risk-management", "both", "uncertainty"]),
    },
    thesisDrivers: strings(v.thesisDrivers, `${path}.thesisDrivers`),
    riskDrivers: strings(v.riskDrivers, `${path}.riskDrivers`),
    eventIds: strings(v.eventIds, `${path}.eventIds`),
  };
}

function references(value: unknown, path: string): BriefSectionReference[] {
  return array(value, path, (item, itemPath) => {
    const v = object(item, itemPath, ["kind", "id"]);
    return { kind: oneOf(v.kind, `${itemPath}.kind`, ["ticker", "event"]), id: string(v.id, `${itemPath}.id`) };
  });
}

/** Validate untrusted import/AI JSON before it enters local brief history. */
export function parseInvestmentBrief(value: unknown): InvestmentBriefV1 {
  const v = object(value, "brief", ["schema", "id", "generatedAt", "period", "portfolioSummary", "tickers", "events", "needsAttention", "portfolioChanges", "worthKnowing", "noMaterialChange"]);
  if (v.schema !== INVESTMENT_BRIEF_SCHEMA) fail("brief.schema", "unsupported schema version");
  const period = object(v.period, "brief.period", ["from", "to"]);
  const summary = object(v.portfolioSummary, "brief.portfolioSummary", ["attention", "headline", "keyRisks", "keyOpportunities"]);
  const generatedAt = timestamp(v.generatedAt, "brief.generatedAt");
  const from = date(period.from, "brief.period.from");
  const to = date(period.to, "brief.period.to");
  if (from > to) fail("brief.period", "from is after to");
  const result: InvestmentBriefV1 = {
    schema: INVESTMENT_BRIEF_SCHEMA, id: string(v.id, "brief.id"), generatedAt,
    period: { from, to },
    portfolioSummary: {
      attention: oneOf(summary.attention, "brief.portfolioSummary.attention", ["normal", "elevated", "urgent", "uncertain"]),
      headline: string(summary.headline, "brief.portfolioSummary.headline"),
      keyRisks: strings(summary.keyRisks, "brief.portfolioSummary.keyRisks"),
      keyOpportunities: strings(summary.keyOpportunities, "brief.portfolioSummary.keyOpportunities"),
    },
    tickers: array(v.tickers, "brief.tickers", assessment), events: array(v.events, "brief.events", event),
    needsAttention: references(v.needsAttention, "brief.needsAttention"),
    portfolioChanges: references(v.portfolioChanges, "brief.portfolioChanges"),
    worthKnowing: references(v.worthKnowing, "brief.worthKnowing"),
    noMaterialChange: references(v.noMaterialChange, "brief.noMaterialChange"),
  };
  const symbols = new Set(result.tickers.map((ticker) => ticker.symbol));
  const eventIds = new Set(result.events.map((item) => item.id));
  if (symbols.size !== result.tickers.length) fail("brief.tickers", "duplicate symbol");
  if (eventIds.size !== result.events.length) fail("brief.events", "duplicate event id");
  for (const ticker of result.tickers) for (const id of ticker.eventIds) if (!eventIds.has(id)) fail(`brief.tickers.${ticker.symbol}.eventIds`, "unknown event id");
  for (const section of ["needsAttention", "portfolioChanges", "worthKnowing", "noMaterialChange"] as const) {
    for (const ref of result[section]) {
      if (!(ref.kind === "ticker" ? symbols : eventIds).has(ref.id)) fail(`brief.${section}`, "unknown reference");
    }
  }
  return result;
}
