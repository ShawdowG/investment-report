import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { derivePortfolioLedger, type PortfolioTransaction } from "@/lib/domain/portfolio";
import type { QuoteSnapshot } from "@/lib/domain/quote-data";
import type { ResearchDispatch } from "@/lib/domain/research-dispatch";
import type { Thesis } from "@/lib/domain/thesis";
import { getPortfolio } from "@/lib/storage/portfolio-store";
import { getPortfolioTransactions } from "@/lib/storage/portfolio-transactions-store";
import { getDispatches } from "@/lib/storage/research-dispatches-store";
import { DispatchList } from "./dispatch-list";
import { ResearchCaseContext } from "./research-case-context";

vi.mock("@/lib/storage/portfolio-store", () => ({ getPortfolio: vi.fn() }));
vi.mock("@/lib/storage/portfolio-transactions-store", () => ({ getPortfolioTransactions: vi.fn() }));
vi.mock("@/lib/storage/research-dispatches-store", () => ({ getDispatches: vi.fn() }));

const note: ResearchDispatch = {
  id: "note-1",
  title: "A thought without a ticker",
  body: "Compare power and cooling providers",
  ticker: "",
  createdAt: "2026-12-08T12:00:00Z",
  updatedAt: "2026-12-08T12:00:00Z",
  metrics: [{ label: "My target", value: "$240" }],
};
const thesis = {
  symbol: "NVDA",
  thesisPoints: ["Demand may outlast expectations"],
  concerns: { execution: "Margins may fall" },
  classifiedPoints: [],
  plannedAction: "hold",
} as unknown as Thesis;
const purchase: PortfolioTransaction = {
  id: "buy-1", type: "buy", symbol: "NVDA", date: "2026-12-01",
  createdAt: "2026-12-01T12:00:00Z", currency: "USD", quantity: 10, price: 100,
};
const quote: QuoteSnapshot = {
  symbol: "NVDA", lastClose: 120, currency: "USD", asOf: "2026-12-08", dayDelta: null,
};

let container: HTMLDivElement;
let root: Root;

async function renderCase(snapshot?: QuoteSnapshot) {
  await act(async () => {
    root.render(<ResearchCaseContext symbol="NVDA" quote={snapshot} thesis={thesis} />);
  });
  return container.textContent ?? "";
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(getPortfolio).mockReturnValue([]);
  vi.mocked(getPortfolioTransactions).mockReturnValue([]);
  vi.mocked(getDispatches).mockReturnValue([]);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("Research presentation states", () => {
  it("keeps a note without a ticker visible in the notes list and search", () => {
    const html = renderToStaticMarkup(<DispatchList items={[note]} onSelect={() => {}} query="cooling" />);
    expect(html).toContain("A thought without a ticker");
    expect(html).toContain("Without ticker");
    expect(html).toContain("Your number · My target: $240");
  });

  it("shows an empty case without invented purchase or result numbers", async () => {
    const content = await renderCase();
    expect(content).toContain("Demand may outlast expectations");
    expect(content).toContain("Not bought");
    expect(content).toContain("No purchases recorded");
    expect(content).not.toContain("Unrealized · open position");
  });

  it("shows purchases but withholds the result when the quote is missing", async () => {
    vi.mocked(getPortfolioTransactions).mockReturnValue([purchase]);
    vi.mocked(getPortfolio).mockReturnValue(derivePortfolioLedger([purchase]).positions);
    const content = await renderCase();
    expect(content).toContain("2026-12-01 · 10 shares");
    expect(content).toContain("Quote missing");
    expect(content).toContain("Unavailable");
  });

  it("labels the dated quote and unrealized amount for an open position", async () => {
    vi.mocked(getPortfolioTransactions).mockReturnValue([purchase]);
    vi.mocked(getPortfolio).mockReturnValue(derivePortfolioLedger([purchase]).positions);
    const content = await renderCase(quote);
    expect(content).toContain("quote 2026-12-08");
    expect(content).toContain("+$200.00 (+20.00%)");
    expect(content).toContain("not realized");
  });
});
