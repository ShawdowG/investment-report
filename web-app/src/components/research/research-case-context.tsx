"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { ResearchDispatch } from "@/lib/domain/research-dispatch";
import type { QuoteSnapshot } from "@/lib/domain/quote-data";
import type { Thesis } from "@/lib/domain/thesis";
import { getPortfolio } from "@/lib/storage/portfolio-store";
import { getPortfolioTransactions } from "@/lib/storage/portfolio-transactions-store";
import { getDispatches } from "@/lib/storage/research-dispatches-store";
import { getResearchPosition, type ResearchPosition } from "@/lib/research/research-position";
import { fmtDate, fmtMoney, fmtMoneySigned, fmtPct } from "@/lib/utils/format";

const PHASE_LABEL = { before_buy: "Before buying", at_buy: "At purchase", follow_up: "Follow-up" };
const TYPE_LABEL = { research: "Research", theory: "Theory", thought: "Thought" };

interface Props { symbol: string; quote?: QuoteSnapshot; thesis: Thesis }

export function ResearchCaseContext({ symbol, quote, thesis }: Props) {
  const [position, setPosition] = useState<ResearchPosition | null>(null);
  const [notes, setNotes] = useState<ResearchDispatch[]>([]);

  useEffect(() => {
    const refresh = () => {
      setPosition(getResearchPosition(symbol, getPortfolio(), getPortfolioTransactions(), quote));
      setNotes(getDispatches().filter((note) => note.ticker?.toUpperCase() === symbol.toUpperCase())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    };
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [symbol, quote]);

  const noteHref = `/research?view=dispatches&new=1&ticker=${encodeURIComponent(symbol)}`;
  const risk = Object.values(thesis.concerns).find((value) => typeof value === "string" && value.trim())
    ?? thesis.classifiedPoints.find((point) => point.type === "risk")?.point;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(18rem,.75fr)]">
      <div className="min-w-0 space-y-4">
        <Card className="gap-3 border-l-4 border-l-primary p-card-padding">
          <SourceLabel>Current assessment · your view</SourceLabel>
          <h2 className="font-h2 text-h2 text-text-primary">Main thesis</h2>
          <p className="font-body-main text-body-main text-text-primary">{thesis.thesisPoints[0] ?? "Add a concise current view to your case."}</p>
          <dl className="divide-y divide-border-subtle font-body-compact text-body-compact">
            <div className="grid gap-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]"><dt className="text-text-secondary">Risk</dt><dd className="min-w-0 text-text-primary">{risk || "No risk summary yet"}</dd></div>
            <div className="grid gap-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]"><dt className="text-text-secondary">Next action</dt><dd className="min-w-0 text-text-primary">{thesis.plannedAction || "Not set"}</dd></div>
          </dl>
        </Card>
        <Card className="gap-3 p-card-padding">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><SourceLabel>Dated thoughts · preserved as written</SourceLabel><h2 className="font-h2 text-h2 text-text-primary">Note timeline</h2></div>
            <Button asChild variant="ghost" size="sm"><Link href={noteHref}>New note</Link></Button>
          </div>
          {notes.length ? <ol className="ml-1 space-y-4 border-l border-border-subtle pl-4">{notes.map((note) => (
            <li key={note.id} className="relative min-w-0 before:absolute before:-left-[1.3rem] before:top-1 before:size-2 before:rounded-full before:bg-primary">
              <p className="text-xs text-text-secondary"><time dateTime={note.createdAt}>{fmtDate(note.createdAt)}</time>{note.type ? ` · ${TYPE_LABEL[note.type]}` : ""}{note.phase ? ` · ${PHASE_LABEL[note.phase]}` : ""}</p>
              <Link href={`/research?view=dispatches&id=${encodeURIComponent(note.id)}`} className="font-body-compact text-body-compact font-semibold text-text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{note.title}</Link>
              {note.body ? <p className="line-clamp-2 break-words font-body-compact text-body-compact text-text-secondary">{note.body}</p> : null}
              {note.metrics?.length ? <p className="mt-1 break-words text-xs text-text-secondary">Your numbers: {note.metrics.map((metric) => `${metric.label} ${metric.value}`).join(" · ")}</p> : null}
            </li>
          ))}</ol> : <p className="font-body-compact text-body-compact text-text-secondary">No notes for {symbol} yet. Add one without changing your current thesis.</p>}
        </Card>
      </div>
      <div className="min-w-0 space-y-4">
        <Card className="gap-3 p-card-padding">
          <SourceLabel>Actual purchases · from Portfolio</SourceLabel>
          <h2 className="font-h2 text-h2 text-text-primary">Open position</h2>
          {!position ? <p role="status" className="text-text-secondary">Loading position…</p> : (
            <>
              {position.status === "not_bought" ? <p className="text-text-secondary">Not bought. You can build this case and write notes before your first trade.</p> : null}
              {position.status === "closed" ? <p className="text-text-secondary">No open position. Realized results remain in Portfolio.</p> : null}
              {position.position ? (
                <>
                  <dl className="grid grid-cols-2 gap-2 max-[370px]:grid-cols-1">
                    <Metric label="Open shares · Portfolio" value={String(position.position.quantity)} />
                    <Metric label="Average cost · Portfolio" value={fmtMoney(position.position.avgPrice, position.position.currency)} />
                  </dl>
                  <div className="border-t border-border-subtle pt-3">
                    <SourceLabel>Market data · {position.quote?.asOf ? `quote ${fmtDate(position.quote.asOf)}` : "no dated quote"}</SourceLabel>
                    <dl className="grid grid-cols-2 gap-2 max-[370px]:grid-cols-1">
                      <Metric label="Last quote" value={position.status === "quote_missing" ? "Quote missing" : position.status === "currency_mismatch" ? "Currency mismatch" : fmtMoney(position.quote!.lastClose, position.quote!.currency)} />
                      <Metric label="Unrealized · open position" value={position.status === "ready" && position.pnl !== null && position.pnlPct !== null ? `${fmtMoneySigned(position.pnl, position.position.currency)} (${fmtPct(position.pnlPct)})` : "Unavailable"} detail={position.status === "ready" ? "Amount and percent · not realized" : "Requires a valid dated quote"} />
                    </dl>
                  </div>
                </>
              ) : null}
              <div className="border-t border-border-subtle pt-3">
                <h3 className="font-body-compact text-body-compact font-semibold text-text-primary">Purchases</h3>
                {position.purchases.length ? (
                  <ul className="mt-2 divide-y divide-border-subtle">
                    {position.purchases.map((buy) => <li key={buy.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2 font-body-compact text-body-compact"><span>{fmtDate(buy.date)} · {buy.quantity} shares</span><span className="font-data-mono">{fmtMoney(buy.price, buy.currency)} per share</span></li>)}
                  </ul>
                ) : <p className="mt-2 text-text-secondary">No purchases recorded.</p>}
                {position.purchases.length ? <p className="mt-1 text-xs text-text-secondary">History can include shares later sold. The position above uses current open holdings.</p> : null}
              </div>
              <p className="text-xs text-text-secondary">Edit purchases and see realized results in Portfolio.</p>
              <Link href="/portfolio" className="inline-flex w-fit text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Open Portfolio →</Link>
            </>
          )}
        </Card>
        <Card className="gap-2 p-card-padding">
          <h2 className="font-body-compact text-body-compact font-semibold text-text-primary">Where these details come from</h2>
          <dl className="divide-y divide-border-subtle text-sm">
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2"><dt className="text-text-secondary">Your view</dt><dd>Thesis, risk, and your numbers</dd></div>
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2"><dt className="text-text-secondary">Portfolio</dt><dd>Purchases, shares, and average cost</dd></div>
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2"><dt className="text-text-secondary">Market</dt><dd>Dated quote and calculated unrealized result</dd></div>
          </dl>
        </Card>
      </div>
    </div>
  );
}

function SourceLabel({ children }: { children: ReactNode }) {
  return <p className="font-label-caps text-label-caps uppercase text-text-secondary">{children}</p>;
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="min-w-0 rounded-md bg-surface-container-low p-2.5"><dt className="text-xs text-text-secondary">{label}</dt><dd className="break-words font-data-mono text-body-compact font-semibold text-text-primary">{value}</dd>{detail ? <dd className="text-xs text-text-secondary">{detail}</dd> : null}</div>;
}
