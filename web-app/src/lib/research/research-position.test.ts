import { describe, expect, it } from "vitest";
import { derivePortfolioLedger, type PortfolioTransaction } from "@/lib/domain/portfolio";
import { getResearchPosition } from "./research-position";

const transactions: PortfolioTransaction[] = [
  { id: "1", type: "buy", symbol: "NVDA", date: "2026-01-10", createdAt: "2026-01-10T12:00:00Z", currency: "USD", quantity: 10, price: 100 },
  { id: "2", type: "buy", symbol: "NVDA", date: "2026-02-10", createdAt: "2026-02-10T12:00:00Z", currency: "USD", quantity: 10, price: 200 },
];
const quote = { symbol: "NVDA", lastClose: 180, currency: "USD", asOf: "2026-03-01", dayDelta: null };

describe("Research position", () => {
  it("uses the ledger average for multiple purchases and labels only the open position result", () => {
    const positions = derivePortfolioLedger(transactions).positions;
    const result = getResearchPosition("NVDA", positions, transactions, quote);
    expect(result.purchases).toHaveLength(2);
    expect(result.position?.avgPrice).toBe(150);
    expect(result.pnl).toBe(600);
    expect(result.pnlPct).toBe(20);
  });

  it("does not invent a return without an open position or a matching quote", () => {
    const positions = derivePortfolioLedger(transactions).positions;
    expect(getResearchPosition("NVDA", positions, transactions).status).toBe("quote_missing");
    expect(getResearchPosition("NVDA", positions, transactions).pnl).toBeNull();
    expect(getResearchPosition("NVDA", positions, transactions, { ...quote, currency: "NOK" }).status).toBe("currency_mismatch");
    expect(getResearchPosition("AAPL", positions, transactions, quote).status).toBe("not_bought");
    const sold: PortfolioTransaction[] = [...transactions, { id: "3", type: "sell", symbol: "NVDA", date: "2026-03-02", createdAt: "2026-03-02T12:00:00Z", currency: "USD", quantity: 20, price: 180 }];
    const closed = getResearchPosition("NVDA", derivePortfolioLedger(sold).positions, sold, quote);
    expect(closed.status).toBe("closed");
    expect(closed.pnl).toBeNull();
  });
});
