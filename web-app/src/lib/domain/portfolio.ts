export const PORTFOLIO_CURRENCIES = ["USD"] as const;

export type PortfolioCurrency = (typeof PORTFOLIO_CURRENCIES)[number];
export type PortfolioTransactionType = "buy" | "sell" | "dividend" | "fee";

interface TransactionBase {
  id: string;
  type: PortfolioTransactionType;
  date: string;
  currency: PortfolioCurrency;
  note?: string;
  createdAt: string;
}

interface TradeTransactionBase extends TransactionBase {
  symbol: string;
  quantity: number;
  price: number;
}

export interface BuyTransaction extends TradeTransactionBase {
  type: "buy";
}

export interface SellTransaction extends TradeTransactionBase {
  type: "sell";
}

export type TradeTransaction = BuyTransaction | SellTransaction;

export interface DividendTransaction extends TransactionBase {
  type: "dividend";
  symbol: string;
  amount: number;
}

export interface FeeTransaction extends TransactionBase {
  type: "fee";
  symbol?: string;
  amount: number;
}

export type PortfolioTransaction =
  | TradeTransaction
  | DividendTransaction
  | FeeTransaction;

export type PortfolioTransactionInput =
  | {
      type: "buy";
      symbol: string;
      quantity: number;
      price: number;
      date: string;
      currency: PortfolioCurrency;
      note?: string;
    }
  | {
      type: "sell";
      symbol: string;
      quantity: number;
      price: number;
      date: string;
      currency: PortfolioCurrency;
      note?: string;
    }
  | {
      type: "dividend";
      symbol: string;
      amount: number;
      date: string;
      currency: PortfolioCurrency;
      note?: string;
    }
  | {
      type: "fee";
      symbol?: string;
      amount: number;
      date: string;
      currency: PortfolioCurrency;
      note?: string;
    };

export interface PortfolioPosition {
  symbol: string;
  quantity: number;
  avgPrice: number;
  currency?: PortfolioCurrency;
  addedAt?: string;
  platform?: string;
}

export interface RealizedResult {
  currency: PortfolioCurrency;
  tradingPnL: number;
  dividends: number;
  fees: number;
  total: number;
}

export interface PortfolioLedgerSummary {
  positions: PortfolioPosition[];
  realizedByCurrency: Partial<Record<PortfolioCurrency, RealizedResult>>;
}

export class PortfolioLedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PortfolioLedgerError";
  }
}

const round = (value: number): number =>
  Math.round((value + Number.EPSILON) * 1e8) / 1e8;

function normalizeSymbol(value: string): string {
  return value.trim().toUpperCase();
}

function transactionOrder(a: PortfolioTransaction, b: PortfolioTransaction): number {
  return a.date.localeCompare(b.date)
    || a.createdAt.localeCompare(b.createdAt)
    || a.id.localeCompare(b.id);
}

export function derivePortfolioLedger(
  transactions: PortfolioTransaction[],
): PortfolioLedgerSummary {
  const holdings = new Map<string, {
    symbol: string;
    currency: PortfolioCurrency;
    quantity: number;
    costBasis: number;
    addedAt?: string;
  }>();
  const realizedByCurrency: Partial<Record<PortfolioCurrency, RealizedResult>> = {};

  function realized(currency: PortfolioCurrency): RealizedResult {
    const current = realizedByCurrency[currency];
    if (current) return current;
    const created: RealizedResult = {
      currency,
      tradingPnL: 0,
      dividends: 0,
      fees: 0,
      total: 0,
    };
    realizedByCurrency[currency] = created;
    return created;
  }

  for (const transaction of [...transactions].sort(transactionOrder)) {
    const result = realized(transaction.currency);
    if (transaction.type === "fee") {
      result.fees = round(result.fees + transaction.amount);
      result.total = round(result.tradingPnL + result.dividends - result.fees);
      continue;
    }
    if (transaction.type === "dividend") {
      result.dividends = round(result.dividends + transaction.amount);
      result.total = round(result.tradingPnL + result.dividends - result.fees);
      continue;
    }

    const symbol = normalizeSymbol(transaction.symbol);
    const existing = holdings.get(symbol);
    if (existing && existing.currency !== transaction.currency) {
      throw new PortfolioLedgerError(
        `${symbol} mixes ${existing.currency} and ${transaction.currency}. Currency conversion is not supported.`,
      );
    }
    const holding = existing ?? {
      symbol,
      currency: transaction.currency,
      quantity: 0,
      costBasis: 0,
      addedAt: transaction.type === "buy" ? transaction.date : undefined,
    };

    if (transaction.type === "buy") {
      holding.quantity = round(holding.quantity + transaction.quantity);
      holding.costBasis = round(holding.costBasis + transaction.quantity * transaction.price);
      holding.addedAt ??= transaction.date;
      holdings.set(symbol, holding);
      continue;
    }

    if (transaction.quantity > holding.quantity + 1e-8) {
      throw new PortfolioLedgerError(
        `The ${transaction.date} sale of ${transaction.quantity} ${symbol} exceeds the ${holding.quantity} available at that time.`,
      );
    }
    const averageCost = holding.quantity === 0 ? 0 : holding.costBasis / holding.quantity;
    const releasedCost = round(averageCost * transaction.quantity);
    result.tradingPnL = round(
      result.tradingPnL + transaction.quantity * transaction.price - releasedCost,
    );
    result.total = round(result.tradingPnL + result.dividends - result.fees);
    holding.quantity = round(holding.quantity - transaction.quantity);
    holding.costBasis = round(holding.costBasis - releasedCost);
    if (Math.abs(holding.quantity) < 1e-8) {
      holding.quantity = 0;
      holding.costBasis = 0;
    }
    holdings.set(symbol, holding);
  }

  const positions = [...holdings.values()]
    .filter((holding) => holding.quantity > 0)
    .map((holding): PortfolioPosition => ({
      symbol: holding.symbol,
      quantity: holding.quantity,
      avgPrice: round(holding.costBasis / holding.quantity),
      currency: holding.currency,
      addedAt: holding.addedAt,
    }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  return { positions, realizedByCurrency };
}

export function legacyPositionsToTransactions(
  value: unknown,
): PortfolioTransaction[] {
  if (!Array.isArray(value)) return [];
  const transactions: PortfolioTransaction[] = [];
  value.forEach((entry, index) => {
    if (typeof entry !== "object" || entry === null) return;
    const candidate = entry as Partial<PortfolioPosition>;
    const symbol = typeof candidate.symbol === "string"
      ? normalizeSymbol(candidate.symbol)
      : "";
    if (!symbol || typeof candidate.quantity !== "number" || !(candidate.quantity > 0)) return;
    if (typeof candidate.avgPrice !== "number" || !(candidate.avgPrice > 0)) return;
    const originalDate = typeof candidate.addedAt === "string"
      && /^\d{4}-\d{2}-\d{2}/.test(candidate.addedAt)
      ? candidate.addedAt
      : "1970-01-01T00:00:00.000Z";
    transactions.push({
      id: `legacy-position-${index}-${symbol}`,
      type: "buy",
      symbol,
      quantity: candidate.quantity,
      price: candidate.avgPrice,
      currency: "USD",
      date: originalDate.slice(0, 10),
      createdAt: originalDate,
      note: "Migrated from the previous position store; original trade date and currency were not recorded.",
    });
  });
  return transactions;
}
