import type { PortfolioPosition, PortfolioTransaction } from "@/lib/domain/portfolio";
import type { QuoteSnapshot } from "@/lib/domain/quote-data";

export interface ResearchPosition {
  position: PortfolioPosition | null;
  purchases: Extract<PortfolioTransaction, { type: "buy" }>[];
  quote: QuoteSnapshot | null;
  pnl: number | null;
  pnlPct: number | null;
  status: "not_bought" | "closed" | "quote_missing" | "currency_mismatch" | "ready";
}

export function getResearchPosition(
  symbol: string,
  positions: PortfolioPosition[],
  transactions: PortfolioTransaction[],
  quote?: QuoteSnapshot,
): ResearchPosition {
  const normalized = symbol.toUpperCase();
  const position = positions.find((item) => item.symbol === normalized) ?? null;
  const purchases = transactions.filter((item): item is Extract<PortfolioTransaction, { type: "buy" }> =>
    item.type === "buy" && item.symbol === normalized,
  );
  const base = { position, purchases, quote: quote ?? null, pnl: null, pnlPct: null };
  if (!position) return { ...base, status: purchases.length ? "closed" : "not_bought" };
  if (!quote || !Number.isFinite(quote.lastClose) || quote.lastClose <= 0) {
    return { ...base, status: "quote_missing" };
  }
  if (position.currency && position.currency !== quote.currency) {
    return { ...base, status: "currency_mismatch" };
  }
  const cost = position.quantity * position.avgPrice;
  const pnl = position.quantity * quote.lastClose - cost;
  return {
    ...base,
    status: "ready",
    pnl,
    pnlPct: cost > 0 ? (pnl / cost) * 100 : null,
  };
}
