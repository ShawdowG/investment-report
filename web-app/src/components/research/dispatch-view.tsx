"use client";

import { useState } from "react";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tag } from "@/components/ui/stitch";
import type { ResearchDispatch } from "@/lib/domain/research-dispatch";
import { fmtDateTime } from "@/lib/utils/format";
import { MarkdownBody } from "./markdown-body";

interface DispatchViewProps {
  dispatch: ResearchDispatch;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function DispatchView({ dispatch, onBack, onEdit, onDelete }: DispatchViewProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <article className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4 mr-1" />
          Back
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onEdit}>
            <Pencil className="size-4 mr-1" />
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirmDelete(true)}
            className="text-text-secondary hover:text-destructive"
          >
            <Trash2 className="size-4 mr-1" />
            Delete
          </Button>
        </div>
      </div>
      <header className="space-y-2">
        <h1 className="font-h1 text-h1 text-text-primary">{dispatch.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Tag className="font-data-mono">{dispatch.ticker || "Without ticker"}</Tag>
          {dispatch.type ? <Tag>{({ research: "Research", theory: "Theory", thought: "Thought" } as const)[dispatch.type]}</Tag> : null}
          {dispatch.phase ? <Tag>{({ before_buy: "Before buying", at_buy: "At purchase", follow_up: "Follow-up" } as const)[dispatch.phase]}</Tag> : null}
          <span className="font-label-caps text-label-caps text-text-secondary uppercase">
            Created {fmtDateTime(dispatch.createdAt)}
          </span>
          {dispatch.updatedAt ? (
            <span className="font-label-caps text-label-caps text-text-secondary uppercase">
              · Edited {fmtDateTime(dispatch.updatedAt)}
            </span>
          ) : null}
        </div>
      </header>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(17rem,.8fr)]">
        <div className="min-w-0 rounded-lg border border-border-subtle border-l-4 border-l-primary bg-surface p-card-padding">
          <p className="mb-3 font-label-caps text-label-caps uppercase text-text-secondary">Your dated thought</p>
          {dispatch.body ? <MarkdownBody source={dispatch.body} /> : <p className="font-body-compact text-body-compact text-text-secondary">No note text added.</p>}
        </div>
        <aside className="min-w-0 rounded-lg border border-border-subtle bg-surface p-card-padding">
          <h2 className="mb-2 font-h2 text-h2">About this note</h2>
          <dl className="divide-y divide-border-subtle font-body-compact text-body-compact">
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2"><dt className="text-text-secondary">Ticker</dt><dd>{dispatch.ticker || "Not selected"}</dd></div>
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2"><dt className="text-text-secondary">Phase</dt><dd>{dispatch.phase ? ({ before_buy: "Before buying", at_buy: "At purchase", follow_up: "Follow-up" } as const)[dispatch.phase] : "Not selected"}</dd></div>
          </dl>
          <h3 className="mt-3 font-body-compact text-body-compact font-semibold">Your numbers</h3>
          {dispatch.metrics?.length ? <dl className="mt-2 space-y-2">{dispatch.metrics.map((metric, index) => <div key={`${metric.label}-${index}`} className="break-words"><dt className="text-xs text-text-secondary">{metric.label}</dt><dd className="font-data-mono">{metric.value}</dd></div>)}</dl> : <p className="mt-1 text-text-secondary">No numbers added.</p>}
          <p className="mt-3 text-xs text-text-secondary">Your estimates are separate from Portfolio purchases and market quotes.</p>
        </aside>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this note?"
        description={`Delete “${dispatch.title}” from this browser? This cannot be undone.`}
        confirmLabel="Delete note"
        destructive
        onConfirm={() => {
          setConfirmDelete(false);
          onDelete();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </article>
  );
}
