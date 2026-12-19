"use client";

import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/stitch";
import type { BriefSectionReference, InvestmentBriefV1, TickerAssessment } from "@/lib/domain/investment-brief";
import type { QuoteSnapshotMap } from "@/lib/domain/quote-data";
import { BRIEF_HISTORY_KEY, loadBriefHistory, saveBrief } from "@/lib/storage/brief-history-store";
import { BriefGenerator } from "./brief-generator";

const sectionConfig = [
  { key: "needsAttention", title: "Needs attention", empty: "Nothing needs attention in this brief." },
  { key: "portfolioChanges", title: "Portfolio changes", empty: "No portfolio changes recorded." },
  { key: "worthKnowing", title: "Worth knowing", empty: "No additional events recorded." },
  { key: "noMaterialChange", title: "No material change", empty: "No unchanged items recorded." },
] as const;

function readable(value: string) {
  return value.replaceAll("-", " ");
}

function formatTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function referenceLabel(brief: InvestmentBriefV1, ref: BriefSectionReference): string {
  if (ref.kind === "ticker") return `${ref.id} · ${readable(brief.tickers.find((ticker) => ticker.symbol === ref.id)?.signal.kind ?? "review")}`;
  const event = brief.events.find((item) => item.id === ref.id);
  return event ? `${event.symbol} · ${event.title}` : ref.id;
}

function BriefSection({ brief, config }: { brief: InvestmentBriefV1; config: (typeof sectionConfig)[number] }) {
  const refs = brief[config.key];
  const compact = config.key === "noMaterialChange";
  return (
    <section aria-labelledby={`${config.key}-heading`}>
      <Card className={compact ? "gap-2 px-card-padding py-3" : "gap-3 p-card-padding"}>
        <h3 id={`${config.key}-heading`} className="font-h2 text-h2 text-text-primary">{config.title}</h3>
        {refs.length ? (
          <ul className={compact ? "flex flex-wrap gap-2 font-body-compact text-body-compact" : "space-y-2 font-body-compact text-body-compact"}>
            {refs.map((ref, index) => <li key={`${ref.kind}-${ref.id}-${index}`} className={compact ? "rounded-md bg-surface-container-low px-2 py-1 text-text-primary" : "rounded-md bg-surface-container-low p-3 text-text-primary"}>{referenceLabel(brief, ref)}</li>)}
          </ul>
        ) : <p className="font-body-compact text-body-compact text-text-secondary">{config.empty}</p>}
      </Card>
    </section>
  );
}

function TickerCard({ ticker, brief, attention }: { ticker: TickerAssessment; brief: InvestmentBriefV1; attention: boolean }) {
  const events = ticker.eventIds.map((id) => brief.events.find((item) => item.id === id)).filter((event) => event !== undefined);
  return (
    <Card className="gap-3 p-card-padding">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-h2 text-h2 text-text-primary">{ticker.symbol}</h3>
          <p className="font-body-compact text-body-compact text-text-secondary">{readable(ticker.policy)} · {readable(ticker.thesisState)} thesis</p>
        </div>
        <span className="rounded-md bg-primary-container px-2 py-1 text-sm font-semibold text-on-primary-container">{readable(ticker.signal.kind)}</span>
      </div>
      <p className="text-sm text-text-secondary">{attention ? "Needs attention" : "No attention flag"} · Driven by {readable(ticker.signal.driver)}</p>
      <p className="text-sm text-text-primary">{ticker.signal.explanation}</p>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div><h4 className="font-semibold">Thesis drivers</h4><p className="text-text-secondary">{ticker.thesisDrivers.join(" · ") || "None recorded"}</p></div>
        <div><h4 className="font-semibold">Risk drivers</h4><p className="text-text-secondary">{ticker.riskDrivers.join(" · ") || "None recorded"}</p></div>
      </div>
      <div className="text-sm">
        <h4 className="font-semibold">Relevant events</h4>
        {events.length ? <ul className="mt-1 space-y-2">{events.map((event) => <li key={event.id} className="text-text-secondary"><span className="font-medium text-text-primary">{event.title}</span> · {event.date} · {readable(event.importance)} · {event.sourceCount} source{event.sourceCount === 1 ? "" : "s"}<p>{event.summary}</p></li>)}</ul> : <p className="text-text-secondary">No events linked.</p>}
      </div>
    </Card>
  );
}

export function BriefDetail({ brief, latest }: { brief: InvestmentBriefV1; latest: InvestmentBriefV1 }) {
  const isLatest = brief.id === latest.id;
  const attentionSymbols = new Set(brief.needsAttention.filter((ref) => ref.kind === "ticker").map((ref) => ref.id));
  return (
    <div className="space-y-6">
      <Card className="gap-3 p-card-padding">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-h2 text-h2 text-text-primary">{isLatest ? "Latest brief" : "Historical brief"}</h2>
          <span className="text-sm text-text-secondary">{formatTime(brief.generatedAt)}</span>
        </div>
        <p className="text-sm text-text-secondary">Period {brief.period.from} to {brief.period.to} · {readable(brief.portfolioSummary.attention)} attention</p>
        <p className="font-medium text-text-primary">{brief.portfolioSummary.headline}</p>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div><h3 className="font-semibold">Key risks</h3><p className="text-text-secondary">{brief.portfolioSummary.keyRisks.join(" · ") || "None recorded"}</p></div>
          <div><h3 className="font-semibold">Key opportunities</h3><p className="text-text-secondary">{brief.portfolioSummary.keyOpportunities.join(" · ") || "None recorded"}</p></div>
        </div>
      </Card>
      {!isLatest ? (
        <Card className="gap-2 p-card-padding" role="note">
          <h2 className="font-semibold">Compared with latest · {formatTime(latest.generatedAt)}</h2>
          <p className="text-sm text-text-secondary">Attention: {readable(brief.portfolioSummary.attention)} → {readable(latest.portfolioSummary.attention)}</p>
          <p className="text-sm text-text-secondary">Latest headline: {latest.portfolioSummary.headline}</p>
          <ul className="space-y-1 text-sm text-text-secondary">{brief.tickers.map((ticker) => {
            const current = latest.tickers.find((item) => item.symbol === ticker.symbol);
            return <li key={ticker.symbol}>{ticker.symbol}: {readable(ticker.signal.kind)} → {current ? readable(current.signal.kind) : "not in latest brief"}</li>;
          })}{latest.tickers.filter((ticker) => !brief.tickers.some((item) => item.symbol === ticker.symbol)).map((ticker) => <li key={ticker.symbol}>{ticker.symbol}: not in historical brief → {readable(ticker.signal.kind)}</li>)}</ul>
        </Card>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">{sectionConfig.slice(0, 3).map((config) => <BriefSection key={config.key} brief={brief} config={config} />)}</div>
      <BriefSection brief={brief} config={sectionConfig[3]} />
      <section aria-labelledby="ticker-assessments-heading" className="space-y-3">
        <SectionHeader title="Ticker assessments" id="ticker-assessments-heading" caption="Signals and reasons from this saved brief." />
        {brief.tickers.length ? <div className="grid gap-4 lg:grid-cols-2">{brief.tickers.map((ticker) => <TickerCard key={ticker.symbol} ticker={ticker} brief={brief} attention={attentionSymbols.has(ticker.symbol)} />)}</div> : <p className="text-sm text-text-secondary">No ticker assessments in this brief.</p>}
      </section>
    </div>
  );
}

export function BriefsClient({ quotes, publicSymbols, publicEvents, eventError }: { quotes: QuoteSnapshotMap; publicSymbols: string[]; publicEvents: unknown; eventError: string | null }) {
  const [briefs, setBriefs] = useState<InvestmentBriefV1[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function refresh() {
      const result = loadBriefHistory();
      if (result.ok) { setBriefs(result.briefs); setError(null); }
      else { setBriefs([]); setError(result.message); }
      setLoaded(true);
    }
    refresh();
    function onStorage(event: StorageEvent) { if (event.key === BRIEF_HISTORY_KEY || event.key === null) refresh(); }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  async function importFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const brief = saveBrief(JSON.parse(await file.text()) as unknown);
      const result = loadBriefHistory();
      if (!result.ok) throw new Error(result.message);
      setBriefs(result.briefs);
      setSelectedId(brief.id);
      setError(null);
      setStatus(`Saved ${brief.id} in this browser.`);
    } catch (failure) {
      setStatus(`Brief not saved: ${failure instanceof Error ? failure.message : "Invalid file."}`);
    }
  }

  const latest = briefs[0];
  const selected = briefs.find((brief) => brief.id === selectedId) ?? latest;
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1"><h1 className="font-h1 text-h1 text-text-primary">Portfolio briefs</h1><p className="font-body-compact text-body-compact text-text-secondary">Generate a brief from local holdings, or import a version 1 brief. Saved briefs stay in this browser.</p></div>
        <Button type="button" onClick={() => inputRef.current?.click()} disabled={Boolean(error)}><Upload aria-hidden="true" /> Import brief JSON</Button>
        <input ref={inputRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Choose brief JSON file" onChange={importFile} />
      </header>
      {status ? <p role="status" className="text-sm text-text-secondary">{status}</p> : null}
      {!error ? <BriefGenerator quotes={quotes} publicSymbols={publicSymbols} publicEvents={publicEvents} eventError={eventError} onGenerated={(brief) => { const result = loadBriefHistory(); if (result.ok) { setBriefs(result.briefs); setSelectedId(brief.id); setStatus(null); } else setError(result.message); }} /> : null}
      {error ? <Card className="p-card-padding" role="alert"><p>Saved brief history could not be read: {error}</p><p className="text-sm text-text-secondary">Restore a valid backup in Settings before importing another brief. Existing data was not changed.</p></Card> : null}
      {!loaded ? <p role="status">Loading local brief history…</p> : null}
      {loaded && !error && !latest ? <Card className="p-card-padding"><p className="font-medium">No saved briefs yet.</p><p className="text-sm text-text-secondary">Generate one from your holdings or import a structured investment-brief-v1 JSON file.</p></Card> : null}
      {latest && selected ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0"><BriefDetail brief={selected} latest={latest} /></div>
          <aside aria-labelledby="history-heading" className="xl:sticky xl:top-4"><Card className="gap-3 p-card-padding"><h2 id="history-heading" className="font-h2 text-h2">History</h2><ol className="space-y-2">{briefs.map((brief, index) => <li key={brief.id}><Button type="button" variant={selected.id === brief.id ? "secondary" : "outline"} className="h-auto w-full justify-start whitespace-normal py-2 text-left" aria-current={selected.id === brief.id ? "true" : undefined} onClick={() => setSelectedId(brief.id)}><span className="min-w-0"><span className="block font-medium">{index === 0 ? "Latest · " : ""}{formatTime(brief.generatedAt)}</span><span className="block break-words text-xs text-text-secondary">{brief.portfolioSummary.headline}</span></span></Button></li>)}</ol></Card></aside>
        </div>
      ) : null}
    </div>
  );
}
