"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { DispatchInput } from "@/lib/storage/contracts";

interface DispatchFormProps {
  initial?: DispatchInput;
  submitLabel?: string;
  onSave: (input: DispatchInput) => void;
  onCancel?: () => void;
}

// Allowed ticker characters: A-Z, 0-9, dot, hyphen, caret, equals.
// Covers symbols like BRK.B, BTC-USD, ^GSPC, ES=F.
const TICKER_ALLOWED = /^[A-Z0-9.\-^=]*$/;

function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase();
}

export function DispatchForm({
  initial,
  submitLabel = "Save",
  onSave,
  onCancel,
}: DispatchFormProps) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [ticker, setTicker] = useState(initial?.ticker ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [type, setType] = useState<NonNullable<DispatchInput["type"]>>(initial?.type ?? "");
  const [phase, setPhase] = useState<NonNullable<DispatchInput["phase"]>>(initial?.phase ?? "");
  const [metrics, setMetrics] = useState<{ label: string; value: string }[]>(initial?.metrics ?? []);
  const [error, setError] = useState<string | null>(null);
  const [tickerError, setTickerError] = useState<string | null>(null);

  function handleTickerBlur() {
    const normalized = normalizeTicker(ticker);
    if (normalized !== ticker) {
      setTicker(normalized);
    }
    if (!normalized) {
      setTickerError(null);
      return;
    }
    if (!TICKER_ALLOWED.test(normalized)) {
      setTickerError("Ticker may only contain letters, digits, and . - ^ =");
    } else {
      setTickerError(null);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Title is required.");
      return;
    }
    const normalizedTicker = normalizeTicker(ticker);
    if (normalizedTicker && !TICKER_ALLOWED.test(normalizedTicker)) {
      setTickerError("Ticker may only contain letters, digits, and . - ^ =");
      return;
    }
    onSave({
      title: trimmedTitle,
      body,
      ticker: normalizedTicker,
      type,
      phase,
      metrics,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-3">
        <Field label="Title" htmlFor="dispatch-title">
          <input
            id="dispatch-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Weekly market take, NVDA earnings post-mortem…"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "dispatch-title-error" : undefined}
            className="w-full rounded-md border border-border-subtle bg-surface-elevated px-3 py-1.5 font-body-main text-body-main text-text-primary shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </Field>
      </div>
      <Field label="Note" htmlFor="dispatch-body">
        <textarea
          id="dispatch-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="What do you think, and why? Markdown is supported."
          rows={10}
          className="w-full rounded-md border border-border-subtle bg-surface-elevated px-3 py-2 font-data-mono text-data-mono text-text-primary shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 leading-relaxed"
        />
      </Field>
      <details className="rounded-lg border border-border-subtle bg-surface p-3" open={Boolean(initial?.ticker || initial?.type || initial?.phase || initial?.metrics?.length)}>
        <summary className="cursor-pointer rounded-sm font-body-compact text-body-compact text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">More options · ticker, type, phase, your numbers</summary>
        <div className="grid gap-3 pt-3 sm:grid-cols-3">
        <Field label="Ticker (optional)" htmlFor="dispatch-ticker">
          <input
            id="dispatch-ticker"
            type="text"
            value={ticker}
            onChange={(e) => {
              setTicker(e.target.value);
              if (tickerError) setTickerError(null);
            }}
            onBlur={handleTickerBlur}
            placeholder="NVDA"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={tickerError ? true : undefined}
            aria-describedby={tickerError ? "dispatch-ticker-error" : undefined}
            className="w-full rounded-md border border-border-subtle bg-surface-elevated px-3 py-1.5 font-data-mono text-data-mono text-text-primary shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
          {tickerError ? (
            <p
              id="dispatch-ticker-error"
              className="font-body-compact text-body-compact text-regime-risk-off"
            >
              {tickerError}
            </p>
          ) : null}
        </Field>
        <Field label="Type" htmlFor="dispatch-type">
          <select id="dispatch-type" value={type} onChange={(event) => setType(event.target.value as NonNullable<DispatchInput["type"]>)} className="w-full rounded-md border border-border-subtle bg-surface-elevated px-3 py-2 text-text-primary">
            <option value="">None</option><option value="research">Research</option><option value="theory">Theory</option><option value="thought">Thought</option>
          </select>
        </Field>
        <Field label="Phase" htmlFor="dispatch-phase">
          <select id="dispatch-phase" value={phase} onChange={(event) => setPhase(event.target.value as NonNullable<DispatchInput["phase"]>)} className="w-full rounded-md border border-border-subtle bg-surface-elevated px-3 py-2 text-text-primary">
            <option value="">None</option><option value="before_buy">Before buying</option><option value="at_buy">At purchase</option><option value="follow_up">Follow-up</option>
          </select>
        </Field>
        </div>
        <div className="space-y-2 pt-3">
          <p className="font-body-compact text-body-compact text-text-secondary">Your numbers are your own estimates, separate from portfolio trades and market quotes.</p>
          {metrics.map((metric, index) => (
            <div key={index} className="flex flex-wrap gap-2">
              <input aria-label={`Number ${index + 1} label`} value={metric.label} maxLength={60} onChange={(event) => setMetrics(metrics.map((item, i) => i === index ? { ...item, label: event.target.value } : item))} placeholder="My target" className="min-w-0 flex-1 rounded-md border border-border-subtle bg-surface-elevated px-3 py-2 text-text-primary" />
              <input aria-label={`Number ${index + 1} value`} value={metric.value} maxLength={100} onChange={(event) => setMetrics(metrics.map((item, i) => i === index ? { ...item, value: event.target.value } : item))} placeholder="$240" className="min-w-0 flex-1 rounded-md border border-border-subtle bg-surface-elevated px-3 py-2 text-text-primary" />
              <Button type="button" variant="ghost" size="sm" onClick={() => setMetrics(metrics.filter((_, i) => i !== index))} aria-label={`Remove number ${index + 1}`}>Remove</Button>
            </div>
          ))}
          {metrics.length < 3 ? <Button type="button" variant="outline" size="sm" onClick={() => setMetrics([...metrics, { label: "", value: "" }])}>Add your number</Button> : null}
        </div>
      </details>
      <p className="font-body-compact text-body-compact text-text-secondary">Ticker is optional. Your numbers are personal estimates, separate from Portfolio purchases and market quotes.</p>
      {error ? (
        <p id="dispatch-title-error" role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-text-secondary">
        {label}
      </label>
      {children}
    </div>
  );
}
