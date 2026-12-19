"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { PortfolioTransaction } from "@/lib/domain/portfolio";
import { fmtMoney } from "@/lib/utils/format";

interface TransactionLedgerProps {
  transactions: PortfolioTransaction[];
  onEdit: (transaction: PortfolioTransaction) => void;
  onRemove: (id: string) => void;
}

function details(transaction: PortfolioTransaction): string {
  if (transaction.type === "buy" || transaction.type === "sell") {
    return `${transaction.quantity} × ${fmtMoney(transaction.price, transaction.currency)}`;
  }
  return fmtMoney(transaction.amount, transaction.currency);
}

export function TransactionLedger({ transactions, onEdit, onRemove }: TransactionLedgerProps) {
  const [pendingRemove, setPendingRemove] = useState<PortfolioTransaction | null>(null);

  return (
    <section className="space-y-3" aria-labelledby="transaction-ledger-heading">
      <div>
        <h2 id="transaction-ledger-heading" className="font-h2 text-h2 text-text-primary">Transaction ledger</h2>
        <p className="mt-1 text-xs text-text-secondary">
          Positions use average cost. Realized result includes sales, dividends, and fees.
        </p>
      </div>
      {transactions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border-subtle bg-surface p-card-padding text-sm text-text-secondary">
          No transactions yet. Add a buy, sell, dividend, or fee above.
        </div>
      ) : (
        <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-surface">
          {transactions.map((transaction) => (
            <article key={transaction.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-surface-variant px-2 py-1 text-xs font-semibold uppercase text-text-primary">{transaction.type}</span>
                  <span className="font-data-mono text-sm text-text-primary">{transaction.symbol ?? "Portfolio"}</span>
                  <span className="text-xs text-text-secondary">{transaction.date}</span>
                </div>
                <p className="mt-1 font-data-mono text-sm text-text-primary">{details(transaction)}</p>
                {transaction.note ? <p className="mt-1 truncate text-xs text-text-secondary">{transaction.note}</p> : null}
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => onEdit(transaction)}>
                  <Pencil aria-hidden="true" /> Edit
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPendingRemove(transaction)}>
                  <Trash2 aria-hidden="true" /> Remove
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={pendingRemove !== null}
        title="Remove this transaction?"
        description="Positions and realized results will be recalculated. The removal is blocked if it would make a later sale exceed the available quantity."
        confirmLabel="Remove record"
        destructive
        onConfirm={() => {
          if (pendingRemove) onRemove(pendingRemove.id);
          setPendingRemove(null);
        }}
        onCancel={() => setPendingRemove(null)}
      />
    </section>
  );
}
