export const dynamic = "force-static";

import { AppShell } from "@/components/layout/app-shell";
import { BriefsClient } from "@/components/briefs/briefs-client";
import { loadAllQuoteSnapshots } from "@/lib/quotes/snapshots";
import { listQuoteSymbols } from "@/lib/quotes/load-quote";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadPublicEvents(): { events: unknown; error: string | null } {
  try {
    return { events: JSON.parse(readFileSync(resolve(process.cwd(), "../data/events/public.json"), "utf8")) as unknown, error: null };
  } catch {
    return { events: [], error: "Public market events could not be loaded. Generated assessments will require review." };
  }
}

export default function BriefsPage() {
  const { events, error } = loadPublicEvents();
  return <AppShell><BriefsClient quotes={loadAllQuoteSnapshots()} publicSymbols={listQuoteSymbols()} publicEvents={events} eventError={error} /></AppShell>;
}
