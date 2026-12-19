"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { generateLocalBrief } from "@/lib/briefs/generate-local-brief";
import { HOLDING_POLICIES, OPPORTUNITY_COST_STATES, THESIS_STATES, VALUATION_STATES } from "@/lib/domain/investment-brief";
import type { InvestmentBriefV1 } from "@/lib/domain/investment-brief";
import type { HoldingBriefConfig } from "@/lib/domain/portfolio-brief-assembler";
import type { PortfolioPosition } from "@/lib/domain/portfolio";
import type { QuoteSnapshotMap } from "@/lib/domain/quote-data";
import type { Thesis } from "@/lib/domain/thesis";
import { getPortfolio } from "@/lib/storage/portfolio-store";
import { getTheses } from "@/lib/storage/thesis-store";
import { loadBriefConfigs, saveHoldingConfig } from "@/lib/storage/brief-generation-store";

type Draft = {
  policy: string; thesisState: string; valuationState: string; opportunityCostState: string;
  target: string; soft: string; hard: string; profitLevels: string; priceMove: string;
};

const controlClass = "w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function draftFrom(config?: HoldingBriefConfig): Draft {
  const risk = config?.policy === "employee-stock" ? config.employeeStockRiskProfile : config?.riskProfile;
  return {
    policy: config?.policy ?? "", thesisState: config?.thesisState ?? "", valuationState: config?.valuationState ?? "",
    opportunityCostState: config?.opportunityCostState ?? "", target: risk?.targetWeightPct?.toString() ?? "",
    soft: risk?.softMaxWeightPct?.toString() ?? "", hard: risk?.hardMaxWeightPct?.toString() ?? "",
    profitLevels: config?.profitReviewLevelsPct?.join(", ") ?? "", priceMove: config?.priceMoveReviewPct?.toString() ?? "",
  };
}

function parseDraft(draft: Draft): HoldingBriefConfig {
  if (!HOLDING_POLICIES.includes(draft.policy as HoldingBriefConfig["policy"])) throw new Error("Choose a policy.");
  const numbers = [draft.target, draft.soft, draft.hard];
  if (numbers.some(Boolean) && !numbers.every(Boolean)) throw new Error("Complete all three risk limits or leave all three blank for an uncertain review.");
  const risk = numbers.every(Boolean) ? { targetWeightPct: Number(draft.target), softMaxWeightPct: Number(draft.soft), hardMaxWeightPct: Number(draft.hard) } : undefined;
  const levels = draft.profitLevels.trim() ? draft.profitLevels.split(",").map((value) => Number(value.trim())) : undefined;
  return {
    policy: draft.policy as HoldingBriefConfig["policy"],
    ...(risk ? draft.policy === "employee-stock" ? { employeeStockRiskProfile: risk } : { riskProfile: risk } : {}),
    ...(draft.thesisState ? { thesisState: draft.thesisState as HoldingBriefConfig["thesisState"] } : {}),
    ...(draft.valuationState ? { valuationState: draft.valuationState as HoldingBriefConfig["valuationState"] } : {}),
    ...(draft.opportunityCostState ? { opportunityCostState: draft.opportunityCostState as HoldingBriefConfig["opportunityCostState"] } : {}),
    ...(levels ? { profitReviewLevelsPct: levels } : {}),
    ...(draft.priceMove.trim() ? { priceMoveReviewPct: Number(draft.priceMove) } : {}),
  };
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (value: string) => void }) {
  return <label className="block min-w-0 space-y-1 text-sm font-medium text-text-primary"><span>{label}</span><select className={controlClass} value={value} onChange={(event) => onChange(event.target.value)}><option value="">Choose or leave uncertain</option>{options.map((option) => <option key={option} value={option}>{option.replaceAll("-", " ")}</option>)}</select></label>;
}

function HoldingSettings({ position, thesis, config, onSaved }: { position: PortfolioPosition; thesis?: Thesis; config?: HoldingBriefConfig; onSaved: (symbol: string, config: HoldingBriefConfig) => void }) {
  const [draft, setDraft] = useState(() => draftFrom(config));
  const [message, setMessage] = useState("");
  const change = (field: keyof Draft, value: string) => { setDraft((current) => ({ ...current, [field]: value })); setMessage(""); };
  function save() {
    try {
      const saved = saveHoldingConfig(position.symbol, parseDraft(draft))[position.symbol];
      onSaved(position.symbol, saved);
      setMessage("Settings saved in this browser.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Settings could not be saved."); }
  }
  return <Card className="gap-4 p-card-padding">
    <div><h3 className="font-h2 text-h2">{position.symbol}</h3><p className="text-sm text-text-secondary">{thesis ? `Local thesis updated ${new Date(thesis.updatedAt).toLocaleDateString()}. Review its evidence before choosing states.` : "No local thesis. Generation will require review."} <a className="underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href={`/research/thesis/${encodeURIComponent(position.symbol)}`}>Open thesis</a></p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Choice label="Holding policy (required)" value={draft.policy} options={HOLDING_POLICIES} onChange={(value) => change("policy", value)} />
      <Choice label="Reviewed thesis" value={draft.thesisState} options={THESIS_STATES} onChange={(value) => change("thesisState", value)} />
      <Choice label="Reviewed valuation" value={draft.valuationState} options={VALUATION_STATES} onChange={(value) => change("valuationState", value)} />
      <Choice label="Opportunity cost" value={draft.opportunityCostState} options={OPPORTUNITY_COST_STATES} onChange={(value) => change("opportunityCostState", value)} />
    </div>
    <fieldset className="space-y-2"><legend className="text-sm font-semibold">{draft.policy === "employee-stock" ? "Employee stock risk limits" : "Position risk limits"} · percent of portfolio</legend><div className="grid gap-3 sm:grid-cols-3">{([['target', 'Target weight'], ['soft', 'Soft maximum'], ['hard', 'Hard maximum']] as const).map(([field, label]) => <label key={field} className="space-y-1 text-sm"><span className="block">{label}</span><input className={controlClass} type="number" min="0" max="100" step="any" value={draft[field]} onChange={(event) => change(field, event.target.value)} /></label>)}</div><p className="text-xs text-text-secondary">Leave all limits blank to mark position size uncertain.</p></fieldset>
    <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm"><span className="block">Profit review levels (%) · comma separated</span><input className={controlClass} value={draft.profitLevels} onChange={(event) => change("profitLevels", event.target.value)} placeholder="25, 50" /></label><label className="space-y-1 text-sm"><span className="block">Price move review (%)</span><input className={controlClass} type="number" min="0" step="any" value={draft.priceMove} onChange={(event) => change("priceMove", event.target.value)} placeholder="10" /></label></div>
    <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="secondary" onClick={save}>Save {position.symbol} settings</Button>{message ? <p role="status" className="text-sm text-text-secondary">{message}</p> : null}</div>
  </Card>;
}

export interface BriefGeneratorProps {
  quotes: QuoteSnapshotMap;
  publicSymbols: string[];
  publicEvents: unknown;
  eventError: string | null;
  onGenerated: (brief: InvestmentBriefV1) => void;
}

export function BriefGenerator({ quotes, publicSymbols, publicEvents, eventError, onGenerated }: BriefGeneratorProps) {
  const [positions, setPositions] = useState<PortfolioPosition[]>([]);
  const [theses, setTheses] = useState<Record<string, Thesis>>({});
  const [configs, setConfigs] = useState<Record<string, HoldingBriefConfig>>({});
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    try { setPositions(getPortfolio()); setTheses(getTheses()); setConfigs(loadBriefConfigs()); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Local inputs could not be read."); }
    setLoaded(true);
  }, []);

  function generate() {
    try {
      const brief = generateLocalBrief({ quotes, publicSymbols, publicEvents, eventError, id: globalThis.crypto.randomUUID(), generatedAt: new Date().toISOString() });
      setPositions(getPortfolio()); setTheses(getTheses()); setConfigs(loadBriefConfigs());
      onGenerated(brief);
      setMessage(eventError ? `Brief saved with uncertain reviews. ${eventError}` : "Brief generated and saved in this browser.");
    } catch (error) { setMessage(`Brief not saved: ${error instanceof Error ? error.message : "Generation failed."}`); }
  }

  return <section aria-labelledby="generate-brief-heading" className="space-y-4">
    <Card className="gap-3 p-card-padding"><h2 id="generate-brief-heading" className="font-h2 text-h2">Generate from local holdings</h2><p className="text-sm text-text-secondary">Choose a policy for each holding and save its settings. Review thesis, valuation, opportunity, and risk inputs here. Generation uses saved settings. Holdings and settings stay in this browser.</p>{eventError ? <p role="status" className="text-sm text-text-secondary">{eventError}</p> : null}{loaded && !positions.length ? <p className="text-sm text-text-secondary">No holdings found. Add holdings on the Portfolio page first.</p> : null}<div><Button type="button" onClick={generate} disabled={!loaded || !positions.length}>Generate brief</Button></div>{message ? <p role="status" className="text-sm text-text-secondary">{message}</p> : null}</Card>
    {loaded && positions.length ? <div className="space-y-3">{positions.map((position) => <HoldingSettings key={position.symbol} position={position} thesis={theses[position.symbol]} config={configs[position.symbol]} onSaved={(symbol, config) => setConfigs((current) => ({ ...current, [symbol]: config }))} />)}</div> : null}
  </section>;
}
