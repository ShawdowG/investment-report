import { describe, expect, it } from "vitest";
import type { Thesis } from "./thesis";
import {
  checkConcentration, crossedProfitReviewLevels, crossedTradeLevels, generatePreliminaryDecision,
} from "./portfolio-decision";

const standard = { targetWeightPct: 7, softMaxWeightPct: 10, hardMaxWeightPct: 15 };
const complete = {
  riskProfile: standard,
  weightPct: 7,
  thesisState: "intact" as const,
  valuationState: "fair" as const,
  opportunityCostState: "low" as const,
  currentPrice: 100,
};

describe("portfolio decision thresholds", () => {
  it("classifies exact target, soft, and hard boundaries", () => {
    expect(checkConcentration(6.99, standard).state).toBe("small");
    expect(checkConcentration(7, standard).state).toBe("normal");
    expect(checkConcentration(9.99, standard).atSoftLimit).toBe(false);
    expect(checkConcentration(10, standard)).toEqual({ state: "elevated", atSoftLimit: true, atHardLimit: false });
    expect(checkConcentration(15, standard)).toEqual({ state: "oversized", atSoftLimit: true, atHardLimit: true });
    expect(checkConcentration(null, standard).state).toBe("uncertain");
    expect(() => checkConcentration(5, { targetWeightPct: 7, softMaxWeightPct: 6, hardMaxWeightPct: 15 })).toThrow(RangeError);
  });

  it("reviews only new profit level crossings", () => {
    expect(crossedProfitReviewLevels(199.99, 200, [500, 200, 300, 200])).toEqual([200]);
    expect(crossedProfitReviewLevels(200, 201, [200])).toEqual([]);
    expect(crossedProfitReviewLevels(undefined, 500, [200, 300, 500])).toEqual([]);
    expect(crossedProfitReviewLevels(199, 501, [500, 200, 300])).toEqual([200, 300, 500]);
  });

  it("uses direction and both quotes for planned trade crossings", () => {
    const levels = [
      { kind: "add" as const, price: 90 },
      { kind: "trim" as const, price: 110 },
      { kind: "sell" as const, price: 120 },
    ];
    expect(crossedTradeLevels(100, 90, levels)).toEqual([{ kind: "add", price: 90 }]);
    expect(crossedTradeLevels(100, 110, levels)).toEqual([{ kind: "trim", price: 110 }]);
    expect(crossedTradeLevels(110, 120, levels)).toEqual([{ kind: "sell", price: 120 }]);
    expect(crossedTradeLevels(110, 111, levels)).toEqual([]);
    expect(crossedTradeLevels(undefined, 120, levels)).toEqual([]);
  });

  it("treats identical ordinary moves differently by policy", () => {
    const move = { ...complete, previousPrice: 80, currentPrice: 100, priceMoveReviewPct: 20 };
    expect(generatePreliminaryDecision({ ...move, policy: "active-conviction" }).signal.kind).toBe("review");
    expect(generatePreliminaryDecision({ ...move, policy: "yolo" }).signal.kind).toBe("hold");
    expect(generatePreliminaryDecision({ ...move, policy: "core-long" }).signal.kind).toBe("hold");
  });

  it("does not automatically trim core-long at +100%", () => {
    const decision = generatePreliminaryDecision({ ...complete, policy: "core-long", previousGainPct: 99, currentGainPct: 100, profitReviewLevelsPct: [100] });
    expect(decision.signal.kind).toBe("review");
    expect(decision.profitLevelsCrossed).toEqual([100]);
  });

  it("ignores ordinary yolo volatility but reviews a configured extreme gain", () => {
    const base = { ...complete, policy: "yolo" as const, previousPrice: 80, currentPrice: 100, priceMoveReviewPct: 20, profitReviewLevelsPct: [200, 300, 500] };
    expect(generatePreliminaryDecision({ ...base, previousGainPct: 50, currentGainPct: 75 }).signal.kind).toBe("hold");
    expect(generatePreliminaryDecision({ ...base, previousGainPct: 199, currentGainPct: 200 }).signal.kind).toBe("review");
  });

  it("uses employee-stock limits independently of ordinary equity limits", () => {
    const employee = { ...complete, policy: "employee-stock" as const, employeeStockRiskProfile: { targetWeightPct: 2, softMaxWeightPct: 4, hardMaxWeightPct: 6 }, weightPct: 6 };
    const decision = generatePreliminaryDecision(employee);
    expect(decision.positionSizeState).toBe("oversized");
    expect(decision.signal).toMatchObject({ kind: "trim-review", driver: "risk-management" });
    expect(generatePreliminaryDecision({ ...employee, policy: "active-conviction" }).signal.kind).toBe("hold");
    expect(generatePreliminaryDecision({ ...complete, policy: "employee-stock", weightPct: 15 }).signal).toMatchObject({ kind: "review", driver: "uncertainty" });
  });

  it("reviews missing data and level crossings without automatic sales", () => {
    expect(generatePreliminaryDecision({ ...complete, policy: "active-conviction", currentPrice: undefined }).signal).toMatchObject({ kind: "review", driver: "uncertainty" });
    expect(generatePreliminaryDecision({ ...complete, policy: "active-conviction", valuationState: "uncertain" }).signal.kind).toBe("review");
    const thesis = { tradeLevels: [{ kind: "sell" as const, price: 110 }] } as Thesis;
    expect(generatePreliminaryDecision({ ...complete, policy: "active-conviction", thesis, previousPrice: 100, currentPrice: 110 }).signal.kind).toBe("sell-review");
  });
});
