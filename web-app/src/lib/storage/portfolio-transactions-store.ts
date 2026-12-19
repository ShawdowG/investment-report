import {
  PORTFOLIO_CURRENCIES,
  PortfolioLedgerError,
  derivePortfolioLedger,
  type PortfolioCurrency,
  type PortfolioLedgerSummary,
  type PortfolioTransaction,
  type PortfolioTransactionInput,
} from "@/lib/domain/portfolio";
import { readJson, removeKey, writeJson } from "./local-storage";

export const PORTFOLIO_TRANSACTIONS_KEY = "portfolio_transactions";

function normalizeSymbol(value: string): string {
  return value.trim().toUpperCase();
}

function isCurrency(value: unknown): value is PortfolioCurrency {
  return typeof value === "string"
    && (PORTFOLIO_CURRENCIES as readonly string[]).includes(value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function sanitize(value: unknown): PortfolioTransaction | null {
  if (typeof value !== "object" || value === null) return null;
  const item = value as Partial<PortfolioTransaction> & Record<string, unknown>;
  if (typeof item.id !== "string" || !item.id || typeof item.createdAt !== "string") return null;
  if (!isDate(item.date) || !isCurrency(item.currency)) return null;
  const note = typeof item.note === "string" && item.note.trim()
    ? item.note.trim()
    : undefined;
  if (item.type === "buy" || item.type === "sell") {
    const symbol = typeof item.symbol === "string" ? normalizeSymbol(item.symbol) : "";
    if (!symbol || !positive(item.quantity) || !positive(item.price)) return null;
    return { ...item, type: item.type, symbol, quantity: item.quantity, price: item.price, note } as PortfolioTransaction;
  }
  if (item.type === "dividend") {
    const symbol = typeof item.symbol === "string" ? normalizeSymbol(item.symbol) : "";
    if (!symbol || !positive(item.amount)) return null;
    return { ...item, type: "dividend", symbol, amount: item.amount, note } as PortfolioTransaction;
  }
  if (item.type === "fee") {
    if (!positive(item.amount)) return null;
    const symbol = typeof item.symbol === "string" && item.symbol.trim()
      ? normalizeSymbol(item.symbol)
      : undefined;
    return { ...item, type: "fee", symbol, amount: item.amount, note } as PortfolioTransaction;
  }
  return null;
}

function readTransactions(): PortfolioTransaction[] {
  const raw = readJson<unknown>(PORTFOLIO_TRANSACTIONS_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(sanitize).filter((item): item is PortfolioTransaction => item !== null);
}

function normalizeInput(input: PortfolioTransactionInput): PortfolioTransactionInput {
  if (!isDate(input.date)) throw new PortfolioLedgerError("Enter a valid transaction date.");
  if (!isCurrency(input.currency)) {
    throw new PortfolioLedgerError("Only USD transactions are supported. FX conversion is not available.");
  }
  const note = input.note?.trim() || undefined;
  if (input.type === "buy" || input.type === "sell") {
    const symbol = normalizeSymbol(input.symbol);
    if (!symbol) throw new PortfolioLedgerError("Enter a ticker symbol.");
    if (!positive(input.quantity)) throw new PortfolioLedgerError("Quantity must be greater than 0.");
    if (!positive(input.price)) throw new PortfolioLedgerError("Price must be greater than 0.");
    return { ...input, symbol, note };
  }
  if (input.type === "dividend") {
    const symbol = normalizeSymbol(input.symbol);
    if (!symbol) throw new PortfolioLedgerError("Enter a ticker symbol for the dividend.");
    if (!positive(input.amount)) throw new PortfolioLedgerError("Amount must be greater than 0.");
    return { ...input, symbol, note };
  }
  if (!positive(input.amount)) throw new PortfolioLedgerError("Amount must be greater than 0.");
  return {
    ...input,
    symbol: input.symbol ? normalizeSymbol(input.symbol) : undefined,
    note,
  };
}

function persist(transactions: PortfolioTransaction[]): PortfolioTransaction[] {
  derivePortfolioLedger(transactions);
  writeJson(PORTFOLIO_TRANSACTIONS_KEY, transactions);
  return getPortfolioTransactions();
}

function makeId(): string {
  return globalThis.crypto?.randomUUID?.()
    ?? `transaction-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function getPortfolioTransactions(): PortfolioTransaction[] {
  return readTransactions().sort((a, b) =>
    b.date.localeCompare(a.date)
    || b.createdAt.localeCompare(a.createdAt)
    || b.id.localeCompare(a.id));
}

export function getPortfolioLedgerSummary(): PortfolioLedgerSummary {
  return derivePortfolioLedger(readTransactions());
}

export function addPortfolioTransaction(
  input: PortfolioTransactionInput,
): PortfolioTransaction[] {
  const normalized = normalizeInput(input);
  const createdAt = new Date().toISOString();
  return persist([...readTransactions(), { ...normalized, id: makeId(), createdAt } as PortfolioTransaction]);
}

export function updatePortfolioTransaction(
  id: string,
  input: PortfolioTransactionInput,
): PortfolioTransaction[] {
  const normalized = normalizeInput(input);
  let found = false;
  const updated = readTransactions().map((transaction) => {
    if (transaction.id !== id) return transaction;
    found = true;
    return { ...normalized, id, createdAt: transaction.createdAt } as PortfolioTransaction;
  });
  if (!found) throw new PortfolioLedgerError("That transaction no longer exists.");
  return persist(updated);
}

export function removePortfolioTransaction(id: string): PortfolioTransaction[] {
  const current = readTransactions();
  const updated = current.filter((transaction) => transaction.id !== id);
  if (updated.length === current.length) return getPortfolioTransactions();
  return persist(updated);
}

export function removeTransactionsForSymbol(rawSymbol: string): PortfolioTransaction[] {
  const symbol = normalizeSymbol(rawSymbol);
  return persist(readTransactions().filter((transaction) => transaction.symbol !== symbol));
}

export function clearPortfolioTransactions(): void {
  removeKey(PORTFOLIO_TRANSACTIONS_KEY);
}

import type { PortfolioTransactionRepository } from "./contracts";
const _conforms: PortfolioTransactionRepository = {
  list: getPortfolioTransactions,
  summarize: getPortfolioLedgerSummary,
  add: addPortfolioTransaction,
  remove: removePortfolioTransaction,
  update: updatePortfolioTransaction,
  clear: clearPortfolioTransactions,
};
void _conforms;
