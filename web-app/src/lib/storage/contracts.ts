import type {
  WatchlistItem,
  WatchlistPriority,
  WatchlistStatus,
} from "@/lib/domain/watchlist";
import type {
  PortfolioLedgerSummary,
  PortfolioTransaction,
  PortfolioTransactionInput,
} from "@/lib/domain/portfolio";
import type { TickerNote } from "@/lib/domain/ticker-note";
import type { ResearchDispatch } from "@/lib/domain/research-dispatch";
import type { Strategy } from "@/lib/domain/strategy";
import type { Thesis } from "@/lib/domain/thesis";
import type {
  QuarterlyReview,
  QuarterlyReviewInput,
} from "@/lib/domain/quarterly-review";
import type { ResearchFileMeta } from "@/lib/domain/research-file";

/**
 * Future-Supabase contract for the 3 client-side stores. Today's localStorage
 * impls satisfy these via `_conforms` assertions at the bottom of each store
 * file. When Supabase lands, a parallel module exporting the same functions
 * (likely Promise-returning — see SPEC-016 §3 out-of-scope) will plug in
 * without touching consumer call sites.
 */

export interface AddWatchlistInput {
  symbol: string;
  status?: WatchlistStatus;
  priority?: WatchlistPriority;
  tags?: string[];
}

export type WatchlistPatch = Partial<
  Pick<WatchlistItem, "status" | "priority" | "tags">
>;

export interface WatchlistRepository {
  list(): WatchlistItem[];
  add(input: string | AddWatchlistInput): WatchlistItem[];
  remove(symbol: string): WatchlistItem[];
  update(symbol: string, patch: WatchlistPatch): WatchlistItem[];
  addMany(symbols: string[]): { added: number; items: WatchlistItem[] };
  clear(): void;
}

export interface PortfolioTransactionRepository {
  list(): PortfolioTransaction[];
  summarize(): PortfolioLedgerSummary;
  add(input: PortfolioTransactionInput): PortfolioTransaction[];
  remove(id: string): PortfolioTransaction[];
  update(id: string, input: PortfolioTransactionInput): PortfolioTransaction[];
  clear(): void;
}

export interface NotesRepository {
  list(symbol: string): TickerNote[];
  add(symbol: string, body: string): TickerNote[];
  remove(symbol: string, id: string): TickerNote[];
}

export interface DispatchInput {
  title: string;
  body: string;
  ticker?: string;
  type?: ResearchDispatch["type"] | "";
  phase?: ResearchDispatch["phase"] | "";
  metrics?: ResearchDispatch["metrics"];
}

export interface ResearchRepository {
  list(): ResearchDispatch[];
  get(id: string): ResearchDispatch | null;
  create(input: DispatchInput): ResearchDispatch;
  update(id: string, patch: Partial<DispatchInput>): ResearchDispatch | null;
  remove(id: string): void;
}

// Distribute Omit across the Strategy union so each variant keeps its
// type-specific fields (shortPeriod, period, buyPrice, etc.) — plain
// Omit<Strategy, ...> would collapse to the intersection and lose them.
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

export type StrategyInputContract = DistributiveOmit<
  Strategy,
  "id" | "createdAt" | "updatedAt"
>;

export interface StrategyRepository {
  list(): Strategy[];
  get(id: string): Strategy | null;
  create(input: StrategyInputContract): Strategy;
  update(id: string, patch: Partial<StrategyInputContract>): Strategy | null;
  remove(id: string): void;
}

export interface ThesisRepository {
  list(): Record<string, Thesis>;
  get(symbol: string): Thesis | null;
  upsert(thesis: Thesis): Thesis;
  remove(symbol: string): void;
}

export interface QuarterlyReviewRepository {
  list(): QuarterlyReview[];
  listByThesis(symbol: string): QuarterlyReview[];
  get(id: string): QuarterlyReview | null;
  create(input: QuarterlyReviewInput): QuarterlyReview;
  remove(id: string): void;
}

// SPEC-027: per-thesis file attachments live in IndexedDB. Async surface so a
// Supabase Storage adapter can satisfy the same shape (SPEC-012 follow-up).
export interface UploadResearchFileInput {
  thesisSymbol: string;
  file: File;
  caption?: string;
  sectionAnchor?: ResearchFileMeta["sectionAnchor"];
}

export interface ResearchFilesRepository {
  list(thesisSymbol: string): Promise<ResearchFileMeta[]>;
  get(id: string): Promise<{ meta: ResearchFileMeta; blob: Blob } | null>;
  upload(input: UploadResearchFileInput): Promise<ResearchFileMeta>;
  delete(id: string): Promise<void>;
  rename(id: string, name: string): Promise<ResearchFileMeta>;
  updateMeta(
    id: string,
    patch: Partial<Pick<ResearchFileMeta, "caption" | "sectionAnchor">>,
  ): Promise<ResearchFileMeta>;
  totalSize(thesisSymbol: string): Promise<number>;
  deleteAll(): Promise<void>;
}
