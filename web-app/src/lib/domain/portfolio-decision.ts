import type { Thesis, TradeLevel } from "./thesis";
import type {
  DecisionSignal, HoldingPolicy, OpportunityCostState, PositionSizeState, RiskProfile,
  ThesisState, ValuationState,
} from "./investment-brief";

export interface ConcentrationCheck {
  state: PositionSizeState;
  atSoftLimit: boolean;
  atHardLimit: boolean;
}

function finiteNonnegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export function validateRiskProfile(profile: RiskProfile): void {
  const { targetWeightPct: target, softMaxWeightPct: soft, hardMaxWeightPct: hard } = profile;
  if (![target, soft, hard].every(finiteNonnegative) || target > soft || soft > hard || hard > 100) {
    throw new RangeError("Risk weights must be finite and ordered: 0 <= target <= soft <= hard <= 100");
  }
}

/** A limit is reached at equality. Unknown weights stay unknown. */
export function checkConcentration(weightPct: number | null | undefined, profile: RiskProfile): ConcentrationCheck {
  validateRiskProfile(profile);
  if (weightPct == null || !finiteNonnegative(weightPct) || weightPct > 100) {
    return { state: "uncertain", atSoftLimit: false, atHardLimit: false };
  }
  const atHardLimit = weightPct >= profile.hardMaxWeightPct;
  const atSoftLimit = weightPct >= profile.softMaxWeightPct;
  return {
    state: atHardLimit ? "oversized" : atSoftLimit ? "elevated" : weightPct < profile.targetWeightPct ? "small" : "normal",
    atSoftLimit, atHardLimit,
  };
}

export function classifyWeight(weightPct: number | null | undefined, profile: RiskProfile): PositionSizeState {
  return checkConcentration(weightPct, profile).state;
}

/** Reviews only new upward crossings; a gain already at a level is not crossed again. */
export function crossedProfitReviewLevels(
  previousGainPct: number | null | undefined,
  currentGainPct: number | null | undefined,
  levelsPct: readonly number[],
): number[] {
  if (levelsPct.some((level) => !finiteNonnegative(level))) throw new RangeError("Profit review levels must be finite and nonnegative");
  if (previousGainPct == null || currentGainPct == null || !Number.isFinite(previousGainPct) || !Number.isFinite(currentGainPct)) return [];
  return [...new Set(levelsPct)].sort((a, b) => a - b).filter((level) => previousGainPct < level && currentGainPct >= level);
}

export interface TradeLevelCrossing {
  kind: TradeLevel["kind"];
  price: number;
  level?: TradeLevel["level"];
}

/** Add levels cross downward; trim/sell levels cross upward. No previous quote means no crossing. */
export function crossedTradeLevels(
  previousPrice: number | null | undefined,
  currentPrice: number | null | undefined,
  levels: readonly TradeLevel[],
): TradeLevelCrossing[] {
  if (previousPrice == null || currentPrice == null || !Number.isFinite(previousPrice) || !Number.isFinite(currentPrice) || previousPrice <= 0 || currentPrice <= 0) return [];
  return levels.filter((level) => Number.isFinite(level.price) && level.price > 0 && (
    level.kind === "add"
      ? previousPrice > level.price && currentPrice <= level.price
      : previousPrice < level.price && currentPrice >= level.price
  )).map(({ kind, price, level }) => ({ kind, price, ...(level === undefined ? {} : { level }) }));
}

export interface PreliminaryDecisionInput {
  policy: HoldingPolicy;
  riskProfile?: RiskProfile;
  /** Employer exposure needs its own limits; ordinary equity limits never substitute. */
  employeeStockRiskProfile?: RiskProfile;
  weightPct?: number | null;
  thesis?: Thesis;
  thesisState?: ThesisState;
  valuationState?: ValuationState;
  opportunityCostState?: OpportunityCostState;
  previousPrice?: number | null;
  currentPrice?: number | null;
  previousGainPct?: number | null;
  currentGainPct?: number | null;
  profitReviewLevelsPct?: readonly number[];
  /** Material one-period move review level; applies to active, employee, and speculative policies. */
  priceMoveReviewPct?: number;
}

export interface PreliminaryDecision {
  signal: DecisionSignal;
  positionSizeState: PositionSizeState;
  profitLevelsCrossed: number[];
  tradeLevelsCrossed: TradeLevelCrossing[];
}

function decision(kind: DecisionSignal["kind"], driver: DecisionSignal["driver"], explanation: string, check: ConcentrationCheck, profitLevelsCrossed: number[], tradeLevelsCrossed: TradeLevelCrossing[]): PreliminaryDecision {
  return { signal: { kind, driver, explanation }, positionSizeState: check.state, profitLevelsCrossed, tradeLevelsCrossed };
}

/**
 * Precedence: broken thesis > sell level > hard concentration > trim level >
 * weakening thesis > soft concentration > extreme valuation > profit review >
 * add level > expensive valuation > ordinary price move > incomplete evidence >
 * opportunity cost > supported add > hold.
 * Every limit and level is a review trigger, never an automatic trade. `trim`
 * and `sell` are valid downstream signals but are not emitted by this preliminary engine.
 * Core-long and yolo ignore ordinary price volatility; both honor their own
 * concentration profile and configured extreme-gain review levels.
 */
export function generatePreliminaryDecision(input: PreliminaryDecisionInput): PreliminaryDecision {
  if (input.priceMoveReviewPct !== undefined && (!finiteNonnegative(input.priceMoveReviewPct) || input.priceMoveReviewPct === 0)) {
    throw new RangeError("Price move review level must be positive and finite");
  }
  const profile = input.policy === "employee-stock"
    ? input.employeeStockRiskProfile
    : input.riskProfile;
  const check = profile
    ? checkConcentration(input.weightPct, profile)
    : { state: "uncertain", atSoftLimit: false, atHardLimit: false } as ConcentrationCheck;
  const profitLevelsCrossed = crossedProfitReviewLevels(input.previousGainPct, input.currentGainPct, input.profitReviewLevelsPct ?? []);
  const tradeLevelsCrossed = crossedTradeLevels(input.previousPrice, input.currentPrice, input.thesis?.tradeLevels ?? []);
  const result = (kind: DecisionSignal["kind"], driver: DecisionSignal["driver"], explanation: string) =>
    decision(kind, driver, explanation, check, profitLevelsCrossed, tradeLevelsCrossed);

  if (input.thesisState === "broken") return result("sell-review", "thesis", "Thesis is broken; review the sell case.");
  if (tradeLevelsCrossed.some((level) => level.kind === "sell")) return result("sell-review", "thesis", "A planned sell level was crossed; review the trade plan.");
  if (check.atHardLimit) return result("trim-review", "risk-management", "Position reached its hard concentration limit.");
  if (tradeLevelsCrossed.some((level) => level.kind === "trim")) return result("trim-review", "risk-management", "A planned trim level was crossed; review the trade plan.");
  if (input.thesisState === "weakening") return result("review", "thesis", "Thesis is weakening; review the evidence.");
  if (check.atSoftLimit) return result("trim-review", "risk-management", "Position reached its soft concentration limit.");
  if (input.valuationState === "extreme") return result("trim-review", "risk-management", "Valuation is extreme; review position risk.");
  if (profitLevelsCrossed.length) return result("review", "risk-management", `Configured profit review level crossed: +${profitLevelsCrossed.join("%, +")}%.`);
  if (tradeLevelsCrossed.some((level) => level.kind === "add")) return result("review", "thesis", "A planned add level was crossed; review the trade plan.");
  if (input.valuationState === "expensive" && input.policy !== "core-long" && input.policy !== "yolo") {
    return result("review", "risk-management", "Valuation is expensive under this policy; review the position.");
  }

  const moveReviewApplies = input.policy !== "core-long" && input.policy !== "yolo";
  if (moveReviewApplies && input.priceMoveReviewPct !== undefined && input.previousPrice != null && input.currentPrice != null && Number.isFinite(input.previousPrice) && input.previousPrice > 0 && Number.isFinite(input.currentPrice) && input.currentPrice > 0) {
    const movePct = Math.abs((input.currentPrice / input.previousPrice - 1) * 100);
    if (movePct >= input.priceMoveReviewPct) return result("review", "risk-management", "Price move reached the configured review level.");
  }

  if (check.state === "uncertain" || input.currentPrice == null || !Number.isFinite(input.currentPrice) || input.currentPrice <= 0 || !input.thesisState || input.thesisState === "uncertain" || !input.valuationState || input.valuationState === "uncertain" || !input.opportunityCostState || input.opportunityCostState === "uncertain") {
    return result("review", "uncertainty", "Quote, position, thesis, valuation, or opportunity evidence is incomplete.");
  }
  if (input.opportunityCostState === "high") return result("review", "risk-management", "High opportunity cost warrants a position review.");
  if ((input.thesisState === "strong" || input.thesisState === "intact") && input.valuationState === "attractive" && check.state === "small" && input.opportunityCostState === "low") {
    return result("add", "both", "Thesis and valuation support an add, with room below target weight and low opportunity cost.");
  }
  return result("hold", "both", "No configured review trigger or adverse thesis evidence was found.");
}
