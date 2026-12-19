import type { InvestmentBriefV1 } from "@/lib/domain/investment-brief";
import { assemblePortfolioBrief } from "@/lib/domain/portfolio-brief-assembler";
import type { QuoteSnapshotMap } from "@/lib/domain/quote-data";
import { getPortfolio } from "@/lib/storage/portfolio-store";
import { getTheses } from "@/lib/storage/thesis-store";
import { loadBriefHistory, saveBrief } from "@/lib/storage/brief-history-store";
import {
  loadBriefConfigs, loadBriefSnapshot, locallyUnchangedSymbols, saveBriefSnapshot,
  type BriefInputSnapshot,
} from "@/lib/storage/brief-generation-store";

export interface LocalBriefSources {
  quotes: QuoteSnapshotMap;
  publicSymbols: readonly string[];
  publicEvents: unknown;
  eventError: string | null;
  id: string;
  generatedAt: string;
}

/** All private reads, comparisons, assembly, and writes happen inside the browser. */
export function generateLocalBrief(sources: LocalBriefSources): InvestmentBriefV1 {
  const positions = getPortfolio();
  if (!positions.length) throw new Error("Add a portfolio holding before generating a brief.");
  const theses = getTheses();
  const configs = loadBriefConfigs();
  const history = loadBriefHistory();
  if (!history.ok) throw new Error(history.message);
  const prior = history.briefs[0];
  const previous = loadBriefSnapshot();
  const usablePrevious = previous?.briefId === prior?.id ? previous : null;
  const current: BriefInputSnapshot = {
    briefId: sources.id, positions, configs, theses,
    quotes: Object.fromEntries(positions.map(({ symbol }) => [symbol, sources.quotes[symbol]]).filter(([, quote]) => quote !== undefined)) as QuoteSnapshotMap,
  };
  const previousPrices = Object.fromEntries(Object.entries(usablePrevious?.quotes ?? {}).map(([symbol, quote]) => [symbol, quote.lastClose]));
  const inputConfigs = sources.eventError
    ? Object.fromEntries(Object.entries(configs).map(([symbol, config]) => [symbol, {
      ...config, thesisState: "uncertain" as const, valuationState: "uncertain" as const,
      opportunityCostState: "uncertain" as const,
    }]))
    : configs;
  const unchanged = locallyUnchangedSymbols(usablePrevious, current);
  // A prior uncertainty review cannot be carried as verified unchanged evidence.
  for (const ticker of prior?.tickers ?? []) {
    if (ticker.signal.driver === "uncertainty") unchanged.delete(ticker.symbol);
  }
  const brief = assemblePortfolioBrief({
    id: sources.id, generatedAt: sources.generatedAt,
    period: { from: prior?.generatedAt.slice(0, 10) ?? sources.generatedAt.slice(0, 10), to: sources.generatedAt.slice(0, 10) },
    positions, theses, configs: inputConfigs, quotes: sources.quotes,
    previousPrices, publicEvents: sources.publicEvents, publicSymbols: new Set(sources.publicSymbols),
    priorBrief: prior, locallyUnchangedSymbols: sources.eventError ? new Set() : unchanged,
  });
  // The assembler validates before either write. A failed history write restores the previous snapshot.
  saveBriefSnapshot(current);
  try { saveBrief(brief); }
  catch (error) { saveBriefSnapshot(previous); throw error; }
  return brief;
}
