import { HOLDING_POLICIES, OPPORTUNITY_COST_STATES, THESIS_STATES, VALUATION_STATES } from "@/lib/domain/investment-brief";
import type { PortfolioPosition } from "@/lib/domain/portfolio";
import type { QuoteSnapshotMap } from "@/lib/domain/quote-data";
import type { Thesis } from "@/lib/domain/thesis";
import { validateRiskProfile } from "@/lib/domain/portfolio-decision";
import type { HoldingBriefConfig } from "@/lib/domain/portfolio-brief-assembler";
import { readJsonResult, writeJson } from "./local-storage";
import { DATASET_REGISTRY } from "./registry";

export const BRIEF_CONFIGS_KEY = DATASET_REGISTRY.briefConfigs.key;
export const BRIEF_SNAPSHOT_KEY = DATASET_REGISTRY.briefSnapshot.key;

export interface BriefInputSnapshot {
  briefId: string;
  positions: PortfolioPosition[];
  configs: Record<string, HoldingBriefConfig>;
  theses: Record<string, Thesis | undefined>;
  quotes: QuoteSnapshotMap;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionalChoice<T extends string>(value: unknown, choices: readonly T[], field: string): T | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !choices.includes(value as T)) throw new Error(`Invalid ${field}.`);
  return value as T;
}

function profile(value: unknown) {
  if (value === undefined) return undefined;
  if (!record(value)) throw new Error("Invalid risk profile.");
  const result = {
    targetWeightPct: value.targetWeightPct,
    softMaxWeightPct: value.softMaxWeightPct,
    hardMaxWeightPct: value.hardMaxWeightPct,
  };
  if (Object.values(result).some((number) => typeof number !== "number")) throw new Error("Complete all risk limits.");
  validateRiskProfile(result as { targetWeightPct: number; softMaxWeightPct: number; hardMaxWeightPct: number });
  return result as { targetWeightPct: number; softMaxWeightPct: number; hardMaxWeightPct: number };
}

export function parseHoldingConfig(value: unknown): HoldingBriefConfig {
  if (!record(value)) throw new Error("Invalid holding settings.");
  const policy = optionalChoice(value.policy, HOLDING_POLICIES, "holding policy");
  if (!policy) throw new Error("Choose a holding policy.");
  const riskProfile = profile(value.riskProfile);
  const employeeStockRiskProfile = profile(value.employeeStockRiskProfile);
  const thesisState = optionalChoice(value.thesisState, THESIS_STATES, "thesis state");
  const valuationState = optionalChoice(value.valuationState, VALUATION_STATES, "valuation state");
  const opportunityCostState = optionalChoice(value.opportunityCostState, OPPORTUNITY_COST_STATES, "opportunity state");
  const profitReviewLevelsPct = value.profitReviewLevelsPct === undefined ? undefined : value.profitReviewLevelsPct;
  if (profitReviewLevelsPct !== undefined && (!Array.isArray(profitReviewLevelsPct) || profitReviewLevelsPct.some((n) => typeof n !== "number" || !Number.isFinite(n) || n < 0))) throw new Error("Profit review levels must be nonnegative numbers.");
  const priceMoveReviewPct = value.priceMoveReviewPct;
  if (priceMoveReviewPct !== undefined && (typeof priceMoveReviewPct !== "number" || !Number.isFinite(priceMoveReviewPct) || priceMoveReviewPct <= 0)) throw new Error("Price move review level must be positive.");
  return {
    policy,
    ...(riskProfile ? { riskProfile } : {}),
    ...(employeeStockRiskProfile ? { employeeStockRiskProfile } : {}),
    ...(thesisState ? { thesisState } : {}),
    ...(valuationState ? { valuationState } : {}),
    ...(opportunityCostState ? { opportunityCostState } : {}),
    ...(profitReviewLevelsPct ? { profitReviewLevelsPct: profitReviewLevelsPct as number[] } : {}),
    ...(priceMoveReviewPct ? { priceMoveReviewPct } : {}),
  };
}

export function parseBriefConfigs(value: unknown): Record<string, HoldingBriefConfig> {
  if (!record(value)) throw new Error("Holding settings must be an object.");
  return Object.fromEntries(Object.entries(value).map(([symbol, config]) => [symbol, parseHoldingConfig(config)]));
}

export function loadBriefConfigs(): Record<string, HoldingBriefConfig> {
  const result = readJsonResult<unknown>(BRIEF_CONFIGS_KEY);
  if (!result.ok) throw new Error(result.message);
  return result.status === "missing" ? {} : parseBriefConfigs(result.value);
}

export function saveHoldingConfig(symbol: string, value: unknown): Record<string, HoldingBriefConfig> {
  const next = { ...loadBriefConfigs(), [symbol]: parseHoldingConfig(value) };
  writeJson(BRIEF_CONFIGS_KEY, next);
  return next;
}

export function parseBriefSnapshot(value: unknown): BriefInputSnapshot | null {
  if (value === null) return null;
  if (!record(value) || typeof value.briefId !== "string" || !Array.isArray(value.positions) || !record(value.configs) || !record(value.theses) || !record(value.quotes)) throw new Error("Previous brief input snapshot is invalid.");
  parseBriefConfigs(value.configs);
  return value as unknown as BriefInputSnapshot;
}

export function loadBriefSnapshot(): BriefInputSnapshot | null {
  const result = readJsonResult<unknown>(BRIEF_SNAPSHOT_KEY);
  if (!result.ok) throw new Error(result.message);
  return result.status === "missing" ? null : parseBriefSnapshot(result.value);
}

export function saveBriefSnapshot(snapshot: BriefInputSnapshot | null): void {
  writeJson(BRIEF_SNAPSHOT_KEY, snapshot);
}

export function locallyUnchangedSymbols(previous: BriefInputSnapshot | null, current: BriefInputSnapshot): Set<string> {
  if (!previous) return new Set();
  return new Set(current.positions.filter((position) => {
    const symbol = position.symbol;
    const priorPosition = previous.positions.find((item) => item.symbol === symbol);
    return JSON.stringify(priorPosition) === JSON.stringify(position)
      && JSON.stringify(previous.configs[symbol]) === JSON.stringify(current.configs[symbol])
      && JSON.stringify(previous.theses[symbol]) === JSON.stringify(current.theses[symbol])
      && JSON.stringify(previous.quotes[symbol]) === JSON.stringify(current.quotes[symbol]);
  }).map((position) => position.symbol));
}
