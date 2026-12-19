import { parseInvestmentBrief, type InvestmentBriefV1 } from "@/lib/domain/investment-brief";
import { readJsonResult, writeJson } from "./local-storage";
import { DATASET_REGISTRY } from "./registry";

export const BRIEF_HISTORY_KEY = DATASET_REGISTRY.briefHistory.key;

export function parseBriefHistory(value: unknown): InvestmentBriefV1[] {
  if (!Array.isArray(value)) throw new Error("Brief history must be an array.");
  const briefs = value.map(parseInvestmentBrief);
  const ids = new Set(briefs.map((brief) => brief.id));
  if (ids.size !== briefs.length) throw new Error("Brief history contains duplicate IDs.");
  return briefs.sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt) || a.id.localeCompare(b.id));
}

export type BriefHistoryResult =
  | { ok: true; briefs: InvestmentBriefV1[] }
  | { ok: false; message: string };

export function loadBriefHistory(): BriefHistoryResult {
  const result = readJsonResult<unknown>(BRIEF_HISTORY_KEY);
  if (!result.ok) return { ok: false, message: result.message };
  if (result.status === "missing") return { ok: true, briefs: [] };
  try {
    return { ok: true, briefs: parseBriefHistory(result.value) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Invalid brief history." };
  }
}

export function saveBrief(value: unknown): InvestmentBriefV1 {
  const brief = parseInvestmentBrief(value);
  const history = loadBriefHistory();
  if (!history.ok) throw new Error(`Cannot save while brief history is invalid: ${history.message}`);
  const next = parseBriefHistory([...history.briefs.filter((item) => item.id !== brief.id), brief]);
  writeJson(BRIEF_HISTORY_KEY, next);
  return brief;
}
