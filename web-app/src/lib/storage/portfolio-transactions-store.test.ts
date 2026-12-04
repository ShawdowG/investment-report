import { beforeEach, describe, expect, it } from "vitest";
import {
  addPortfolioTransaction,
  getPortfolioLedgerSummary,
  getPortfolioTransactions,
  removePortfolioTransaction,
  updatePortfolioTransaction,
} from "./portfolio-transactions-store";

beforeEach(() => localStorage.clear());

describe("portfolio transactions store", () => {
  it("adds, edits, and removes records while recalculating positions", () => {
    addPortfolioTransaction({ type: "buy", symbol: "nvda", quantity: 10, price: 100, date: "2026-01-01", currency: "USD" });
    const buy = getPortfolioTransactions()[0];
    updatePortfolioTransaction(buy.id, { type: "buy", symbol: "NVDA", quantity: 12, price: 110, date: "2026-01-01", currency: "USD" });
    expect(getPortfolioLedgerSummary().positions[0]).toMatchObject({ quantity: 12, avgPrice: 110 });
    removePortfolioTransaction(buy.id);
    expect(getPortfolioTransactions()).toEqual([]);
  });

  it("does not persist an oversold ledger", () => {
    addPortfolioTransaction({ type: "buy", symbol: "NVDA", quantity: 2, price: 100, date: "2026-01-01", currency: "USD" });
    expect(() => addPortfolioTransaction({ type: "sell", symbol: "NVDA", quantity: 3, price: 120, date: "2026-01-02", currency: "USD" })).toThrow(/exceeds/);
    expect(getPortfolioTransactions()).toHaveLength(1);
  });
});
