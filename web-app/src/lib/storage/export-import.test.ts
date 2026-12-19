import { afterEach, describe, expect, it } from "vitest";
import { applyImport, buildExportPayload, parseImportText } from "./export-import";
import { DATASET_REGISTRY } from "./registry";
import { getDispatches } from "./research-dispatches-store";
import { BRIEF_HISTORY_KEY, loadBriefHistory, saveBrief } from "./brief-history-store";
import { syntheticBrief } from "./fixtures/synthetic-brief";
import { loadBriefConfigs, loadBriefSnapshot, saveBriefSnapshot, saveHoldingConfig } from "./brief-generation-store";
import {
  deleteAllFiles,
  getFile,
  replaceAllFilesFromBackup,
} from "./research-files-store";

function readBlobText(blob: Blob): Promise<string> {
  const modernBlob = blob as Blob & { text?: () => Promise<string> };
  if (modernBlob.text) return modernBlob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
}

afterEach(async () => {
  await deleteAllFiles();
});

describe("backup import and export", () => {
  it("round-trips all local datasets, unknown fields, metadata, and blob bytes", async () => {
    const thesis = { NVDA: { symbol: "NVDA", createdAt: "a", updatedAt: "b", future: { keep: true } } };
    localStorage.setItem(DATASET_REGISTRY.theses.key, JSON.stringify(thesis));
    localStorage.setItem(DATASET_REGISTRY.watchlist.key, JSON.stringify([{ symbol: "NVDA", future: 7 }]));
    const ledger = [{ id: "buy-1", type: "buy", symbol: "NVDA", quantity: 2, price: 100, currency: "USD", date: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" }];
    localStorage.setItem(DATASET_REGISTRY.portfolioTransactions.key, JSON.stringify(ledger));
    const note = { id: "note-1", title: "Before purchase", body: "My thesis", ticker: "NVDA", type: "theory", phase: "before_buy", metrics: [{ label: "My target", value: "$240" }], createdAt: "2026-01-01T00:00:00Z" };
    localStorage.setItem(DATASET_REGISTRY.dispatches.key, JSON.stringify([note]));
    saveBrief(syntheticBrief("sample", "2026-11-13T12:00:00Z"));
    saveHoldingConfig("NVDA", { policy: "employee-stock", employeeStockRiskProfile: { targetWeightPct: 5, softMaxWeightPct: 10, hardMaxWeightPct: 15 }, thesisState: "intact", valuationState: "fair", opportunityCostState: "low" });
    saveBriefSnapshot({ briefId: "sample", positions: [{ symbol: "NVDA", quantity: 2, avgPrice: 100, currency: "USD" }], configs: loadBriefConfigs(), theses: {}, quotes: {} });
    await replaceAllFilesFromBackup([{
      meta: { id: "file-1", thesisSymbol: "NVDA", name: "note.txt", mimeType: "text/plain", kind: "text", size: 5, uploadedAt: "2026-01-01T00:00:00Z" },
      blob: new Blob(["hello"], { type: "text/plain" }),
    }]);

    const payload = await buildExportPayload(new Date("2026-11-14T00:00:00Z"));
    localStorage.clear();
    await deleteAllFiles();
    await applyImport(payload);

    expect(JSON.parse(localStorage.getItem(DATASET_REGISTRY.theses.key)!)).toEqual(thesis);
    expect(JSON.parse(localStorage.getItem(DATASET_REGISTRY.watchlist.key)!)).toEqual([{ symbol: "NVDA", future: 7 }]);
    expect(JSON.parse(localStorage.getItem(DATASET_REGISTRY.portfolioTransactions.key)!)).toEqual(ledger);
    expect(getDispatches()).toEqual([note]);
    expect(loadBriefHistory()).toMatchObject({ ok: true, briefs: [{ id: "sample" }] });
    expect(loadBriefConfigs().NVDA.employeeStockRiskProfile?.hardMaxWeightPct).toBe(15);
    expect(loadBriefSnapshot()?.briefId).toBe("sample");
    const restored = await getFile("file-1");
    expect(restored?.meta.name).toBe("note.txt");
    expect(restored ? await readBlobText(restored.blob) : null).toBe("hello");
  });

  it("imports a v1 backup without deleting datasets that v1 did not contain", async () => {
    saveBrief(syntheticBrief("keep", "2026-11-13T12:00:00Z"));
    localStorage.setItem(DATASET_REGISTRY.theses.key, JSON.stringify({ KEEP: { future: true } }));
    const parsed = parseImportText(JSON.stringify({
      schema: "investment-report-v1",
      data: { watchlist: [{ symbol: "AAPL" }], dispatches: [{ id: "old", title: "Old note", body: "Still here", createdAt: "2025-01-01T00:00:00Z" }] },
    }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    await applyImport(parsed.payload);
    expect(JSON.parse(localStorage.getItem(DATASET_REGISTRY.watchlist.key)!)).toEqual([{ symbol: "AAPL" }]);
    expect(JSON.parse(localStorage.getItem(DATASET_REGISTRY.theses.key)!)).toEqual({ KEEP: { future: true } });
    expect(getDispatches()).toEqual([{ id: "old", title: "Old note", body: "Still here", createdAt: "2025-01-01T00:00:00Z" }]);
    expect(loadBriefHistory()).toMatchObject({ ok: true, briefs: [{ id: "keep" }] });
  });

  it("converts positions in an early v2 backup when the ledger field is absent", async () => {
    saveBrief(syntheticBrief("keep", "2026-11-13T12:00:00Z"));
    localStorage.setItem(DATASET_REGISTRY.portfolioTransactions.key, JSON.stringify([{ id: "stale" }]));
    const parsed = parseImportText(JSON.stringify({
      schema: "investment-report-v2",
      exportedAt: "2026-01-01T00:00:00Z",
      data: { portfolio: [{ symbol: "AAPL", quantity: 3, avgPrice: 50 }] },
      files: [],
    }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    await applyImport(parsed.payload);
    expect(JSON.parse(localStorage.getItem(DATASET_REGISTRY.portfolioTransactions.key)!)).toEqual([
      expect.objectContaining({ type: "buy", symbol: "AAPL", quantity: 3, price: 50 }),
    ]);
    expect(loadBriefHistory()).toMatchObject({ ok: true, briefs: [{ id: "keep" }] });
  });

  it("rejects invalid v3 brief history without modifying local data", async () => {
    saveBrief(syntheticBrief("keep", "2026-11-13T12:00:00Z"));
    const before = localStorage.getItem(BRIEF_HISTORY_KEY);
    const parsed = parseImportText(JSON.stringify({
      schema: "investment-report-v3", exportedAt: "2026-12-15T00:00:00Z",
      data: { briefHistory: [{ schema: "investment-brief-v9" }] }, files: [],
    }));
    expect(parsed.ok).toBe(false);
    expect(localStorage.getItem(BRIEF_HISTORY_KEY)).toBe(before);
  });
});
