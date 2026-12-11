"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A preview is one line, or a headline followed by one line per item. */
export function splitPreview(preview: string): { headline: string; items: string[] } {
  const [headline, ...rest] = preview.split("\n").map((l) => l.trim()).filter(Boolean);
  return { headline: headline ?? "", items: rest };
}

/** Actions that take something away get the red outlined confirm button; adding or changing things does not. */
export function isDestructivePreview(preview: string): boolean {
  return /\b(delete|remove|archive|void|reset|cancel|permanently)\b/i.test(splitPreview(preview).headline);
}

function PreviewText({ preview, className, hideHeadline }: { preview: string; className?: string; hideHeadline?: boolean }) {
  const { headline, items } = splitPreview(preview);
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      {!hideHeadline && <p className="text-sm font-medium">{headline}</p>}
      {items.length > 0 && (
        <ul className="max-h-60 space-y-1 overflow-y-auto rounded-[12px] bg-card/70 px-3 py-2 text-sm">
          {items.map((line, i) => (
            <li key={i} className="break-words">
              {line}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type State = { kind: "idle" } | { kind: "busy" } | { kind: "done"; text: string } | { kind: "error"; text: string };

/**
 * Approve/Reject for one stored proposal. Both buttons lock on first click so a double-click can't
 * double-run. Irreversible actions (`warning` set) ask "are you sure?" in a popup before running.
 */
const FIELD_LABEL: Record<string, string> = { date: "Date", description: "What it was for" };

export function ProposalCard({
  proposalId,
  preview,
  warning,
  editable,
}: {
  proposalId: string;
  preview: string;
  warning?: string;
  /** Fields the person can fix before approving, with their proposed values. */
  editable?: Record<string, string>;
}) {
  const [edits, setEdits] = useState<Record<string, string>>(editable ?? {});
  const [state, setState] = useState<State>({ kind: "idle" });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const router = useRouter();

  async function decide(decision: "approve" | "reject") {
    setConfirmOpen(false);
    setState({ kind: "busy" });
    try {
      const res = await fetch("/api/chat/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: proposalId, decision, ...(editable && decision === "approve" ? { edits } : {}) }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (body.ok) {
        setState({ kind: "done", text: decision === "approve" ? "Done." : "Dismissed." });
        // The page behind the chat (the ledger, say) re-reads its data, so the change shows up without a reload.
        if (decision === "approve") router.refresh();
      }
      else setState({ kind: "error", text: body.error ?? "That didn't work." });
    } catch {
      setState({ kind: "error", text: "Network problem. Check the page before trying again." });
    }
  }

  const busy = state.kind === "busy";
  const destructive = isDestructivePreview(preview);
  const { headline } = splitPreview(preview);
  const confirmTitle = headline.replace(/:$/, "") || "Are you sure?";
  return (
    <Card className={cn("my-2", warning && destructive ? "border-status-bad-foreground/30 bg-status-bad" : "border-link/30 bg-accent")}>
      <CardContent className="space-y-3 py-3">
        <div className="flex items-start gap-2">
          {warning && destructive && <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
          <PreviewText preview={preview} className="flex-1" />
        </div>
        {editable && state.kind !== "done" && (
          <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
            {Object.keys(editable).map((k) => (
              <label key={k} className={cn("space-y-1 text-xs text-muted-foreground", k === "description" && "sm:col-span-1")}>
                {FIELD_LABEL[k] ?? k}
                <Input
                  value={edits[k] ?? ""}
                  type={k === "date" ? "date" : "text"}
                  maxLength={200}
                  disabled={busy}
                  className="h-8 bg-background text-sm text-foreground"
                  onChange={(e) => setEdits((cur) => ({ ...cur, [k]: e.target.value }))}
                />
              </label>
            ))}
          </div>
        )}
        {state.kind === "done" || state.kind === "error" ? (
          <p className={state.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
            {state.text}
          </p>
        ) : (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={warning && destructive ? "destructive" : "default"}
              disabled={busy}
              onClick={() => (warning ? setConfirmOpen(true) : decide("approve"))}
            >
              {warning ? "Approve…" : "Approve"}
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => decide("reject")}>
              Reject
            </Button>
          </div>
        )}
      </CardContent>
      {warning && (
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{splitPreview(preview).items.length > 0 ? `${confirmTitle}?` : "Are you sure?"}</AlertDialogTitle>
              <AlertDialogDescription render={<div />}>
                <PreviewText preview={preview} hideHeadline={splitPreview(preview).items.length > 0} />
              </AlertDialogDescription>
            </AlertDialogHeader>
            <p className={cn("rounded-[12px] px-3 py-2 text-sm", destructive ? "bg-status-bad text-status-bad-foreground" : "bg-muted text-foreground")}>{warning}</p>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={() => decide("approve")}>
                {destructive ? "Yes, do it" : "Confirm"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Card>
  );
}
