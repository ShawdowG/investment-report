"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/stitch";
import type { Light, PlannedAction, Thesis } from "@/lib/domain/thesis";
import type { ResearchDispatch } from "@/lib/domain/research-dispatch";
import type { QuoteSnapshotMap } from "@/lib/domain/quote-data";
import type { PortfolioPosition, PortfolioTransaction } from "@/lib/domain/portfolio";
import { getTheses } from "@/lib/storage/thesis-store";
import { getDashboardSettings } from "@/lib/storage/dashboard-settings-store";
import { LIGHT_DOT_CLASS, LIGHT_ARIA } from "@/lib/research/thesis-light";
import { getDispatches } from "@/lib/storage/research-dispatches-store";
import { getPortfolio } from "@/lib/storage/portfolio-store";
import { getPortfolioTransactions } from "@/lib/storage/portfolio-transactions-store";
import { getResearchPosition } from "@/lib/research/research-position";
import { fmtDate, fmtMoney, fmtMoneySigned, fmtPct } from "@/lib/utils/format";

const LIGHT_RANK: Record<Light, number> = { red: 0, yellow: 1, green: 2 };
const ACTION_LABEL: Record<PlannedAction, string> = { hold: "Hold", add: "Add", trim: "Trim", sell: "Sell", watch: "Watch" };

interface Props {
  onNewThesis: () => void;
  onNewNote: () => void;
  snapshots: QuoteSnapshotMap;
  query: string;
}

export function ThesesOverview({ onNewThesis, onNewNote, snapshots, query }: Props) {
  const router = useRouter();
  const [theses, setTheses] = useState<Thesis[]>([]);
  const [notes, setNotes] = useState<ResearchDispatch[]>([]);
  const [positions, setPositions] = useState<PortfolioPosition[]>([]);
  const [transactions, setTransactions] = useState<PortfolioTransaction[]>([]);
  const [staleAfterDays, setStaleAfterDays] = useState(90);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setTheses(Object.values(getTheses()));
    setNotes(getDispatches());
    setPositions(getPortfolio());
    setTransactions(getPortfolioTransactions());
    setStaleAfterDays(getDashboardSettings().thesisStaleAfterDays);
    setReady(true);
  }, []);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [...theses].sort((a, b) => LIGHT_RANK[a.currentLight] - LIGHT_RANK[b.currentLight] || b.updatedAt.localeCompare(a.updatedAt)).flatMap((thesis) => {
      const related = notes.filter((note) => note.ticker?.toUpperCase() === thesis.symbol.toUpperCase());
      const latest = related
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const summary = thesis.thesisPoints[0] ?? latest?.title ?? "Open case to add your current view";
      const match = !needle || [thesis.symbol, snapshots[thesis.symbol]?.name, summary, ...related.flatMap((note) => [note.title, note.body])]
        .some((value) => value?.toLowerCase().includes(needle));
      return match ? [{ thesis, latest, summary, position: getResearchPosition(thesis.symbol, positions, transactions, snapshots[thesis.symbol]) }] : [];
    });
  }, [theses, notes, positions, transactions, snapshots, query]);

  if (!ready) return <p className="rounded-lg border border-border-subtle bg-surface p-card-padding text-text-secondary">Loading cases…</p>;
  if (query.trim() && !rows.length) return <p className="rounded-lg border border-border-subtle bg-surface p-card-padding text-text-secondary">No cases match your search.</p>;
  if (!theses.length) return (
    <div className="mx-auto max-w-2xl space-y-4 rounded-lg border border-border-subtle bg-surface px-5 py-8 text-center sm:p-10">
      <BookOpen className="mx-auto size-10 text-primary" aria-hidden="true" />
      <h2 className="font-h2 text-h2 text-text-primary">Start with a thought</h2>
      <p className="text-text-secondary">Write a note now. You can add a ticker and build an investment case later.</p>
      <div className="flex flex-wrap justify-center gap-2"><Button onClick={onNewNote}>Write first note</Button><Button variant="outline" onClick={onNewThesis}>New investment case</Button></div>
    </div>
  );
  return (
    <div className="space-y-3">
      {!query.trim() ? <dl className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:gap-3">
        <SummaryStat label="Active cases" value={theses.length} detail="Your current assessments" />
        <SummaryStat label="Notes" value={notes.length} detail="Including notes without a ticker" />
        <SummaryStat label="Open positions" value={rows.filter(({ position }) => position.position).length} detail="Actual holdings from Portfolio" className="col-span-2 min-[480px]:col-span-1" />
      </dl> : null}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pt-2"><h2 className="font-h2 text-h2 text-text-primary">Your cases</h2><p className="text-xs text-text-secondary">Select a case for details</p></div>
      <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_7rem_7rem_11rem] gap-3 px-4 font-label-caps text-label-caps uppercase text-text-secondary lg:grid">
        <span>Case · your view</span><span>Average cost</span><span>Last quote</span><span>Unrealized</span>
      </div>
      <ul className="space-y-2">{rows.map(({ thesis, latest, summary, position }) => (
        <li key={thesis.symbol}>
          <button type="button" onClick={() => router.push(`/research/thesis/${encodeURIComponent(thesis.symbol)}`)} className="w-full min-w-0 rounded-lg border border-border-subtle bg-surface px-4 py-3 text-left transition-colors hover:bg-surface-variant/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">
            <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 lg:grid-cols-[minmax(0,1fr)_7rem_7rem_11rem] lg:items-center lg:gap-3">
              <div className="col-span-2 min-w-0 border-b border-border-subtle pb-2 lg:col-span-1 lg:border-0 lg:pb-0">
                <p className="flex min-w-0 items-center gap-2 font-data-mono font-semibold text-text-primary"><span className={`inline-block size-2.5 shrink-0 rounded-full ${LIGHT_DOT_CLASS[thesis.currentLight]}`} aria-label={LIGHT_ARIA[thesis.currentLight]} role="img" />{thesis.symbol}<span className="min-w-0 truncate font-body-compact font-normal text-text-secondary">{snapshots[thesis.symbol]?.name}</span></p>
                <p className="truncate font-body-compact text-body-compact text-text-primary">{summary}</p>
                <p className="flex flex-wrap items-center gap-1 text-xs text-text-secondary">{latest ? `Latest note ${fmtDate(latest.createdAt)}` : `Case updated ${fmtDate(thesis.updatedAt)}`}{thesis.plannedAction ? <Tag>{ACTION_LABEL[thesis.plannedAction]}</Tag> : null}{Date.now() - new Date(thesis.updatedAt).getTime() > staleAfterDays * 86_400_000 ? <Tag>Review me</Tag> : null}</p>
              </div>
              {position.position ? (
                <>
                  <p className="order-2 min-w-0 font-data-mono text-body-compact lg:order-none"><span className="block text-xs text-text-secondary lg:sr-only">Average cost · Portfolio</span>{fmtMoney(position.position.avgPrice, position.position.currency)}<span className="block text-xs text-text-secondary">Actual holdings</span></p>
                  <p className="order-3 min-w-0 font-data-mono text-body-compact lg:order-none"><span className="block text-xs text-text-secondary lg:sr-only">Last quote · market</span>{position.status === "ready" ? fmtMoney(position.quote!.lastClose, position.quote!.currency) : position.status === "quote_missing" ? "Quote missing" : "Currency mismatch"}<span className="block text-xs text-text-secondary">{position.quote?.asOf ? `Quote ${fmtDate(position.quote.asOf)}` : "No dated quote"}</span></p>
                  <p className="order-1 col-span-2 font-data-mono text-body-compact font-semibold lg:order-none lg:col-span-1"><span className="block text-xs font-normal text-text-secondary lg:sr-only">Unrealized · open position</span>{position.pnl !== null && position.pnlPct !== null ? `${fmtMoneySigned(position.pnl, position.position.currency)} (${fmtPct(position.pnlPct)})` : "Unavailable"}<span className="block text-xs font-normal text-text-secondary">{position.pnl !== null ? "Open position · not realized" : "Requires a dated quote"}</span></p>
                </>
              ) : <p className="col-span-2 font-body-compact text-body-compact text-text-secondary lg:col-span-3">{position.status === "closed" ? "No open position" : "Not bought"} · No current holding or unrealized result</p>}
            </div>
          </button>
        </li>
      ))}</ul>
      <p className="text-xs text-text-secondary">Assessments are your own. Purchases come from Portfolio; last quotes are dated market data.</p>
    </div>
  );
}

function SummaryStat({ label, value, detail, className = "" }: { label: string; value: number; detail: string; className?: string }) {
  return <div className={`min-w-0 rounded-lg border border-border-subtle bg-surface p-3 sm:p-4 ${className}`}><dt className="font-label-caps text-label-caps uppercase text-text-secondary">{label}</dt><dd className="mt-1 font-data-mono text-h2 text-text-primary">{value}</dd><dd className="text-xs text-text-secondary">{detail}</dd></div>;
}
