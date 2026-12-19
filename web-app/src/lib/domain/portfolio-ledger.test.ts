import { describe, expect, it } from "vitest";
import {
  PortfolioLedgerError,
  derivePortfolioLedger,
  legacyPositionsToTransactions,
  type PortfolioTransaction,
} from "./portfolio";

type WithoutMetadata<T> = T extends unknown
  ? Omit<T, "id" | "createdAt" | "currency">
  : never;

function transaction(
  value: WithoutMetadata<PortfolioTransaction>,
  index: number,
): PortfolioTransaction {
  return {
    ...value,
    id: `t-${index}`,
    createdAt: `2026-01-0${index + 1}T12:00:00.000Z`,
    currency: "USD",
  } as PortfolioTransaction;
}

describe("portfolio transaction ledger", () => {
  it("derives average-cost positions and realized results", () => {
    const summary = derivePortfolioLedger([
      transaction({ type: "buy", symbol: "NVDA", quantity: 10, price: 100, date: "2026-01-01" }, 0),
      transaction({ type: "buy", symbol: "NVDA", quantity: 10, price: 200, date: "2026-01-02" }, 1),
      transaction({ type: "sell", symbol: "NVDA", quantity: 5, price: 180, date: "2026-01-03" }, 2),
      transaction({ type: "dividend", symbol: "NVDA", amount: 20, date: "2026-01-04" }, 3),
      transaction({ type: "fee", symbol: "NVDA", amount: 5, date: "2026-01-05" }, 4),
    ]);

    expect(summary.positions).toEqual([{
      symbol: "NVDA", quantity: 15, avgPrice: 150, currency: "USD", addedAt: "2026-01-01",
    }]);
    expect(summary.realizedByCurrency.USD).toEqual({
      currency: "USD", tradingPnL: 150, dividends: 20, fees: 5, total: 165,
    });
  });

  it("rejects a sale that exceeds holdings at the transaction date", () => {
    expect(() => derivePortfolioLedger([
      transaction({ type: "sell", symbol: "NVDA", quantity: 1, price: 100, date: "2026-01-01" }, 0),
      transaction({ type: "buy", symbol: "NVDA", quantity: 1, price: 90, date: "2026-01-02" }, 1),
    ])).toThrow(PortfolioLedgerError);
  });

  it("converts legacy positions without changing quantity or cost basis", () => {
    const ledger = legacyPositionsToTransactions([
      { symbol: "nvda", quantity: 2.5, avgPrice: 123.45, addedAt: "2025-06-01T08:00:00.000Z", future: true },
    ]);
    expect(ledger[0]).toMatchObject({
      type: "buy", symbol: "NVDA", quantity: 2.5, price: 123.45, currency: "USD", date: "2025-06-01",
    });
    const position = derivePortfolioLedger(ledger).positions[0];
    expect(position.quantity).toBe(2.5);
    expect(position.quantity * position.avgPrice).toBe(308.625);
  });
});
