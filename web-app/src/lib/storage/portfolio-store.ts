import type { PortfolioPosition } from "@/lib/domain/portfolio";
import { removeKey } from "@/lib/storage/local-storage";
import {
  addPortfolioTransaction,
  clearPortfolioTransactions,
  getPortfolioLedgerSummary,
  removeTransactionsForSymbol,
} from "./portfolio-transactions-store";

const LEGACY_STORAGE_KEY = "portfolio_positions";

export function getPortfolio(): PortfolioPosition[] {
  return getPortfolioLedgerSummary().positions;
}

export interface AddPositionInput {
  symbol: string;
  quantity: number;
  avgPrice: number;
  platform?: string;
}

export function addPosition(input: AddPositionInput): PortfolioPosition[] {
  addPortfolioTransaction({
    type: "buy",
    symbol: input.symbol,
    quantity: input.quantity,
    price: input.avgPrice,
    currency: "USD",
    date: new Date().toISOString().slice(0, 10),
    ...(input.platform ? { note: `Platform: ${input.platform}` } : {}),
  });
  return getPortfolio();
}

export function removePosition(rawSymbol: string): PortfolioPosition[] {
  removeTransactionsForSymbol(rawSymbol);
  return getPortfolio();
}

export function clearPortfolio(): void {
  clearPortfolioTransactions();
  removeKey(LEGACY_STORAGE_KEY);
}
