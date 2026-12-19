"use client";

import { useEffect, useMemo, useState } from "react";
import { PortfolioTable } from "./portfolio-table";
import { PortfolioEquityChart } from "./portfolio-equity-chart";
import { TransactionForm } from "./transaction-form";
import { TransactionLedger } from "./transaction-ledger";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tag } from "@/components/ui/stitch";
import type {
  PortfolioLedgerSummary,
  PortfolioPosition,
  PortfolioTransaction,
  PortfolioTransactionInput,
} from "@/lib/domain/portfolio";
import {
  addPortfolioTransaction,
  getPortfolioLedgerSummary,
  getPortfolioTransactions,
  removePortfolioTransaction,
  updatePortfolioTransaction,
} from "@/lib/storage/portfolio-transactions-store";
import { getPortfolioPnL, type PortfolioPnL } from "@/lib/quotes/portfolio-pnl";
import type { QuoteSnapshotMap } from "@/lib/quotes/snapshots";
import type { CompactDailyMap } from "@/lib/quotes/compact-daily";
import { buildEquityCurve } from "@/lib/quotes/portfolio-equity";
import { fmtMoney, fmtMoneySigned, fmtPct } from "@/lib/utils/format";

interface PortfolioViewProps {
  snapshots: QuoteSnapshotMap;
  compactDaily: CompactDailyMap;
}

const EMPTY_PNL: PortfolioPnL = {
  rows: [], missing: [], totalCurrentValue: 0, totalCostBasis: 0, totalPnL: 0,
  totalPnLPct: 0, totalDayPnL: 0, totalDayPnLPct: null,
  totalsByCurrency: {}, hasMixedCurrencies: false,
};
const EMPTY_LEDGER: PortfolioLedgerSummary = { positions: [], realizedByCurrency: {} };

function pnlColorClass(value: number): string {
  if (value > 0) return "text-regime-risk-on";
  if (value < 0) return "text-regime-risk-off";
  return "text-text-secondary";
}

export function PortfolioView({ snapshots, compactDaily }: PortfolioViewProps) {
  const [transactions, setTransactions] = useState<PortfolioTransaction[]>([]);
  const [ledger, setLedger] = useState<PortfolioLedgerSummary>(EMPTY_LEDGER);
  const [ready, setReady] = useState(false);
  const [chartCollapsed, setChartCollapsed] = useState(false);
  const [editing, setEditing] = useState<PortfolioTransaction | null>(null);
  const [pendingEdit, setPendingEdit] = useState<PortfolioTransactionInput | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reload(nextTransactions = getPortfolioTransactions()) {
    setTransactions(nextTransactions);
    setLedger(getPortfolioLedgerSummary());
  }

  useEffect(() => {
    reload();
    setReady(true);
  }, []);

  const positions: PortfolioPosition[] = ledger.positions;
  const pnl = useMemo<PortfolioPnL>(
    () => (ready ? getPortfolioPnL(positions, snapshots) : EMPTY_PNL),
    [ready, positions, snapshots],
  );
  const curve = useMemo(
    () => (ready ? buildEquityCurve(positions, compactDaily) : null),
    [ready, positions, compactDaily],
  );

  function runChange(change: () => PortfolioTransaction[], message: string): boolean {
    try {
      reload(change());
      setError(null);
      setNotice(message);
      return true;
    } catch (cause) {
      setNotice(null);
      setError(cause instanceof Error ? cause.message : "The ledger could not be updated.");
      return false;
    }
  }

  function handleSubmit(input: PortfolioTransactionInput): boolean {
    if (editing) {
      setPendingEdit(input);
      return true;
    }
    return runChange(() => addPortfolioTransaction(input), "Transaction added and portfolio results recalculated.");
  }

  const realized = ledger.realizedByCurrency.USD;
  const realizedTotal = realized?.total ?? 0;
  const hasPositions = positions.length > 0;
  const hasPriced = pnl.rows.length > 0;
  const dayPnLLabel = pnl.totalDayPnLPct !== null
    ? `${fmtMoneySigned(pnl.totalDayPnL)} (${fmtPct(pnl.totalDayPnLPct)})`
    : fmtMoneySigned(pnl.totalDayPnL);

  if (!ready) return null;

  return (
    <div className="space-y-6">
      <TransactionForm editing={editing} onSubmit={handleSubmit} onCancelEdit={() => setEditing(null)} />

      {notice ? <p role="status" className="rounded border border-regime-risk-on/30 bg-regime-risk-on/5 p-3 text-sm text-text-primary">{notice}</p> : null}
      {error ? <p role="alert" className="rounded border border-regime-risk-off/30 bg-regime-risk-off/5 p-3 text-sm text-regime-risk-off">{error}</p> : null}

      {transactions.length > 0 ? (
        <div className="rounded-lg border border-border-subtle bg-surface p-card-padding">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Stat label="Current value" value={pnl.hasMixedCurrencies ? "Grouped" : fmtMoney(pnl.totalCurrentValue)} />
            <Stat label="Cost basis" value={pnl.hasMixedCurrencies ? "Grouped" : fmtMoney(pnl.totalCostBasis)} muted />
            <Stat label="Unrealized" value={pnl.hasMixedCurrencies ? "Grouped" : `${fmtMoneySigned(pnl.totalPnL)} (${fmtPct(pnl.totalPnLPct)})`} colorClass={pnlColorClass(pnl.totalPnL)} />
            <Stat label="Realized" value={fmtMoneySigned(realizedTotal)} colorClass={pnlColorClass(realizedTotal)} />
            <Stat label="Day P&L" value={pnl.hasMixedCurrencies ? "Grouped" : dayPnLLabel} colorClass={pnlColorClass(pnl.totalDayPnL)} />
          </div>
          {realized ? (
            <p className="mt-3 text-xs text-text-secondary">
              Realized USD: sales {fmtMoneySigned(realized.tradingPnL)}, dividends {fmtMoney(realized.dividends)}, fees −{fmtMoney(realized.fees)}.
            </p>
          ) : null}
        </div>
      ) : null}

      <section className="space-y-3" aria-labelledby="derived-positions-heading">
        <div>
          <h2 id="derived-positions-heading" className="font-h2 text-h2 text-text-primary">Derived positions</h2>
          <p className="mt-1 text-xs text-text-secondary">These holdings are calculated from the ledger and cannot be edited directly.</p>
        </div>
        <PortfolioTable positions={positions} pnlRows={hasPositions ? pnl.rows : undefined} />
      </section>

      {hasPositions && pnl.missing.length > 0 ? (
        <div className="space-y-1">
          <p className="text-sm text-text-secondary">{pnl.missing.length} position{pnl.missing.length === 1 ? "" : "s"} without quote data</p>
          <div className="flex flex-wrap gap-1">{pnl.missing.map((symbol) => <Tag key={symbol} className="font-data-mono">{symbol}</Tag>)}</div>
        </div>
      ) : null}

      {hasPositions && hasPriced && curve && curve.points.length > 0 ? (
        <div className="rounded-lg border border-border-subtle bg-surface p-card-padding">
          <PortfolioEquityChart curve={curve} collapsed={chartCollapsed} onToggleCollapsed={() => setChartCollapsed((value) => !value)} />
        </div>
      ) : null}

      <TransactionLedger
        transactions={transactions}
        onEdit={(transaction) => {
          setEditing(transaction);
          setNotice(null);
          setError(null);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onRemove={(id) => runChange(() => removePortfolioTransaction(id), "Transaction removed and portfolio results recalculated.")}
      />

      <p className="text-xs text-text-secondary">
        Ledger data stays in this browser and is included in Settings backups. Average cost is used for realized gains. USD is the only supported currency until an FX policy is added.
      </p>

      <ConfirmDialog
        open={editing !== null && pendingEdit !== null}
        title="Apply these transaction changes?"
        description="This recalculates every later position and realized result. The change is blocked if it creates an oversold position."
        confirmLabel="Apply changes"
        onConfirm={() => {
          if (editing && pendingEdit) {
            runChange(() => updatePortfolioTransaction(editing.id, pendingEdit), "Transaction updated and portfolio results recalculated.");
          }
          setEditing(null);
          setPendingEdit(null);
        }}
        onCancel={() => setPendingEdit(null)}
      />
    </div>
  );
}

function Stat({ label, value, colorClass, muted }: { label: string; value: string; colorClass?: string; muted?: boolean }) {
  return (
    <div className="space-y-0.5">
      <div className="font-label-caps text-label-caps uppercase text-text-secondary">{label}</div>
      <div className={`font-data-mono text-data-mono ${colorClass ?? (muted ? "text-text-secondary" : "text-text-primary")}`}>{value}</div>
    </div>
  );
}
