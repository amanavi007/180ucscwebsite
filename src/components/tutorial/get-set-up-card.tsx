"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { markChecklistFinished, markSlackJoined } from "@/actions/tutorial";
import { SLACK_INVITE_URL } from "@/lib/email/consultant-welcome";
import { tourHref } from "@/lib/tours";
import type { ChecklistStep, TutorialView } from "@/lib/tutorial";

function StepButton({ step }: { step: ChecklistStep }) {
  const variant = step.isNext ? "default" : "outline";
  if (step.key === "slack") {
    return (
      <Button
        size="sm"
        variant={variant}
        nativeButton={false}
        render={
          <a href={SLACK_INVITE_URL} target="_blank" rel="noreferrer" onClick={() => void markSlackJoined()}>
            Join Slack
          </a>
        }
      />
    );
  }
  const href = step.key === "profile" ? tourHref("profile") : tourHref("calendar");
  return <Button size="sm" variant={variant} nativeButton={false} render={<Link href={href}>Start</Link>} />;
}

/** The "Get set up" checklist at the top of Home. Rows tick from real data; the next undone row has the one lime button. */
export function GetSetUpCard({ view }: { view: TutorialView }) {
  useEffect(() => {
    if (view.allDone && view.visibility === "checklist") void markChecklistFinished();
  }, [view.allDone, view.visibility]);

  if (view.visibility === "hidden") return null;

  if (view.visibility === "finished") {
    return (
      <section className="flex items-center justify-between gap-3 rounded-[22px] border bg-status-ok p-4 text-status-ok-foreground">
        <p className="font-semibold">You&apos;re set up. Nice work.</p>
        <Badge variant="ok">4 of 4</Badge>
      </section>
    );
  }

  return (
    <section
      className="max-h-[45dvh] overflow-y-auto rounded-[22px] border bg-accent p-5"
      aria-labelledby="get-set-up"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="get-set-up" className="text-lg">
          Get set up
        </h2>
        <Badge variant="info">{view.doneCount} of 4 done</Badge>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="presentation">
        <div className="h-full bg-foreground" style={{ width: `${(view.doneCount / view.steps.length) * 100}%` }} />
      </div>
      <ul className="mt-2">
        {view.steps.map((step) => (
          <li key={step.key} className="flex items-center gap-3 border-t py-2.5 first:border-t-0">
            <span
              className={
                step.done
                  ? "flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground text-primary"
                  : "size-5 shrink-0 rounded-md border-2 border-foreground"
              }
              aria-hidden="true"
            >
              {step.done && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{step.label}</p>
              {!step.done && <p className="text-sm text-muted-foreground">{step.description}</p>}
            </div>
            {step.done ? (
              <Badge variant={step.badge === "In review" ? "warn" : "ok"}>{step.badge ?? "Done"}</Badge>
            ) : step.key === "signin" ? null : (
              <StepButton step={step} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
