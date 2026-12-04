"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type {
  PortfolioTransaction,
  PortfolioTransactionInput,
  PortfolioTransactionType,
} from "@/lib/domain/portfolio";

interface TransactionFormProps {
  editing?: PortfolioTransaction | null;
  onSubmit: (input: PortfolioTransactionInput) => boolean;
  onCancelEdit?: () => void;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function TransactionForm({ editing, onSubmit, onCancelEdit }: TransactionFormProps) {
  const [type, setType] = useState<PortfolioTransactionType>("buy");
  const [symbol, setSymbol] = useState("");
  const [date, setDate] = useState(today());
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) {
      setType("buy");
      setSymbol("");
      setDate(today());
      setQuantity("");
      setPrice("");
      setAmount("");
      setNote("");
      setError(null);
      return;
    }
    setType(editing.type);
    setSymbol(editing.symbol ?? "");
    setDate(editing.date);
    setQuantity(editing.type === "buy" || editing.type === "sell" ? String(editing.quantity) : "");
    setPrice(editing.type === "buy" || editing.type === "sell" ? String(editing.price) : "");
    setAmount(editing.type === "dividend" || editing.type === "fee" ? String(editing.amount) : "");
    setNote(editing.note ?? "");
    setError(null);
  }, [editing]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ticker = symbol.trim();
    if (type !== "fee" && !ticker) {
      setError("Enter a ticker symbol.");
      return;
    }
    if (!date) {
      setError("Enter a transaction date.");
      return;
    }
    if (type === "buy" || type === "sell") {
      const parsedQuantity = Number(quantity);
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
        setError("Quantity must be greater than 0.");
        return;
      }
      if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
        setError("Price must be greater than 0.");
        return;
      }
      const accepted = onSubmit({
        type,
        symbol: ticker,
        quantity: parsedQuantity,
        price: parsedPrice,
        date,
        currency: "USD",
        note: note.trim() || undefined,
      });
      if (accepted && !editing) {
        setSymbol("");
        setQuantity("");
        setPrice("");
        setNote("");
      }
    } else {
      const parsedAmount = Number(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setError("Amount must be greater than 0.");
        return;
      }
      if (type === "dividend") {
        const accepted = onSubmit({
          type,
          symbol: ticker,
          amount: parsedAmount,
          date,
          currency: "USD",
          note: note.trim() || undefined,
        });
        if (accepted && !editing) {
          setSymbol("");
          setAmount("");
          setNote("");
        }
      } else {
        const accepted = onSubmit({
          type,
          symbol: ticker || undefined,
          amount: parsedAmount,
          date,
          currency: "USD",
          note: note.trim() || undefined,
        });
        if (accepted && !editing) {
          setSymbol("");
          setAmount("");
          setNote("");
        }
      }
    }
    setError(null);
  }

  const isTrade = type === "buy" || type === "sell";

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-border-subtle bg-surface p-card-padding">
      <div>
        <h2 className="font-h2 text-h2 text-text-primary">
          {editing ? `Edit ${editing.type} record` : "Add transaction"}
        </h2>
        <p className="mt-1 text-xs text-text-secondary">
          USD only. The current quote feed does not convert currencies, so non-USD records are rejected.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Type" htmlFor="transaction-type">
          <select
            id="transaction-type"
            value={type}
            onChange={(event) => setType(event.target.value as PortfolioTransactionType)}
            className={inputClass}
          >
            <option value="buy">Buy</option>
            <option value="sell">Sell</option>
            <option value="dividend">Dividend</option>
            <option value="fee">Fee</option>
          </select>
        </Field>
        <Field label={type === "fee" ? "Symbol (optional)" : "Symbol"} htmlFor="transaction-symbol">
          <input
            id="transaction-symbol"
            value={symbol}
            onChange={(event) => setSymbol(event.target.value.toUpperCase())}
            placeholder="NVDA"
            autoCapitalize="characters"
            spellCheck={false}
            className={inputClass}
          />
        </Field>
        <Field label="Date" htmlFor="transaction-date">
          <input id="transaction-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} />
        </Field>
        <Field label="Currency" htmlFor="transaction-currency">
          <select id="transaction-currency" value="USD" disabled className={inputClass}>
            <option value="USD">USD</option>
          </select>
        </Field>
        {isTrade ? (
          <>
            <Field label="Quantity" htmlFor="transaction-quantity">
              <input id="transaction-quantity" type="number" inputMode="decimal" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} className={inputClass} />
            </Field>
            <Field label="Price per unit" htmlFor="transaction-price">
              <input id="transaction-price" type="number" inputMode="decimal" step="any" value={price} onChange={(event) => setPrice(event.target.value)} className={inputClass} />
            </Field>
          </>
        ) : (
          <Field label={type === "fee" ? "Fee amount" : "Dividend amount"} htmlFor="transaction-amount">
            <input id="transaction-amount" type="number" inputMode="decimal" step="any" value={amount} onChange={(event) => setAmount(event.target.value)} className={inputClass} />
          </Field>
        )}
        <div className="sm:col-span-2">
          <Field label="Note (optional)" htmlFor="transaction-note">
            <input id="transaction-note" value={note} onChange={(event) => setNote(event.target.value)} className={inputClass} />
          </Field>
        </div>
      </div>
      {error ? <p role="alert" className="text-sm text-regime-risk-off">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">{editing ? "Review changes" : "Add record"}</Button>
        {editing ? <Button type="button" size="sm" variant="outline" onClick={onCancelEdit}>Cancel edit</Button> : null}
      </div>
    </form>
  );
}

const inputClass = "w-full rounded-md border border-border-subtle bg-surface-elevated px-3 py-2 text-sm text-text-primary outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-70";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-text-secondary">{label}</label>
      {children}
    </div>
  );
}
