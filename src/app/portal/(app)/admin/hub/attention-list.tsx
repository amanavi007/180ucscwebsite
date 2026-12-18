import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { failedChecksMessage, type AttentionItem, type AttentionKind } from "@/lib/admin-attention";

const CHIP: Record<AttentionKind, { label: string; variant: "warn" | "bad" | "info" }> = {
  "task-reviews": { label: "Review", variant: "warn" },
  marks: { label: "Late", variant: "bad" },
  reviewers: { label: "Stuck", variant: "warn" },
  "interview-slots": { label: "Soon", variant: "info" },
  attendance: { label: "Check in", variant: "warn" },
  draft: { label: "Stuck", variant: "warn" },
  "team-page": { label: "Review", variant: "info" },
  "outreach-replies": { label: "Replied", variant: "warn" },
  "outreach-attention": { label: "Review", variant: "info" },
  "finance-pool": { label: "Needs a pool", variant: "warn" },
  "finance-owed": { label: "Owed", variant: "warn" },
  "finance-stale": { label: "Unchecked", variant: "warn" },
  "finance-unsigned": { label: "Needs sign-off", variant: "warn" },
  "finance-unpaid": { label: "Unpaid", variant: "warn" },
};

/** The queue of things that need an exec, one row each with the button that fixes it. */
export function AttentionList({
  items,
  failed = [],
  limit,
  moreHref,
}: {
  items: AttentionItem[];
  /** Names of checks that could not be read. */
  failed?: string[];
  /** Show only the first few rows, with a link to the full list. */
  limit?: number;
  moreHref?: string;
}) {
  const shown = limit ? items.slice(0, limit) : items;
  const hidden = items.length - shown.length;
  const failedMessage = failedChecksMessage(failed);
  return (
    <section aria-labelledby="attention-heading" className="rounded-[22px] border bg-card">
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <h2 id="attention-heading" className="text-lg">
          Needs you{items.length > 0 ? ` · ${items.length}` : ""}
        </h2>
      </div>
      {items.length === 0 && !failedMessage ? (
        <div className="flex items-center gap-2.5 border-t px-5 py-5 text-sm text-muted-foreground">
          <CheckCircle2 className="size-5 text-link" aria-hidden />
          All clear. Nothing needs you right now.
        </div>
      ) : (
        <ul>
          {shown.map((item) => {
            const chip = CHIP[item.kind];
            return (
              <li key={item.kind} className="flex items-center gap-4 border-t px-5 py-4">
                <Badge variant={chip.variant} className="shrink-0">
                  {chip.label}
                </Badge>
                <span className="min-w-0 flex-1 text-[0.9375rem] font-semibold">{item.label}</span>
                <Button size="sm" variant="outline" nativeButton={false} render={<Link href={item.href}>{item.actionLabel}</Link>} />
              </li>
            );
          })}
        </ul>
      )}
      {hidden > 0 && moreHref && (
        <div className="border-t px-5 py-3">
          <Link href={moreHref} className="text-sm font-semibold text-link underline-offset-4 hover:underline">
            See all {items.length} on Today
          </Link>
        </div>
      )}
      {failedMessage && (
        <p role="status" className="border-t px-5 py-3 text-sm text-muted-foreground">
          {failedMessage}
        </p>
      )}
    </section>
  );
}
