"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { archiveContinuedMembers } from "@/actions/members";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/confirm-dialog";
import { roleLabel } from "@/lib/auth/roles";
import {
  buildReview,
  parseContinuedSheet,
  type Review,
  type ReviewReason,
  type ReviewRow,
  type SheetResponse,
} from "@/lib/continued-interest";
import type { Member } from "./member-types";

type Reason = "graduated" | "left";
const REASON_LABEL: Record<Reason, string> = { graduated: "Graduated", left: "Left" };

const WHY: Record<ReviewReason, { label: string; variant: "bad" | "warn" | "info" | "muted" }> = {
  "said-no": { label: "Said no", variant: "bad" },
  "no-response": { label: "No response", variant: "warn" },
  exec: { label: "Exec", variant: "info" },
  "no-response-lead": { label: "No response, leads a team", variant: "warn" },
  "unclear-answer": { label: "Unclear answer", variant: "warn" },
  "shared-name": { label: "Shares a name with another member", variant: "warn" },
};

function ReasonSelect({ value, onChange, label }: { value: Reason | null; onChange: (v: Reason) => void; label: string }) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v as Reason)}>
      <SelectTrigger className="w-36" aria-label={label}>
        <SelectValue placeholder="Pick a reason">{(v: Reason | null) => (v ? REASON_LABEL[v] : "Pick a reason")}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(REASON_LABEL) as Reason[]).map((r) => (
          <SelectItem key={r} value={r}>
            {REASON_LABEL[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ContinuingReview({ members }: { members: Member[] }) {
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const [isPending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("");
  const [since, setSince] = useState(`${new Date().getFullYear()}-12-01`);
  const [responses, setResponses] = useState<SheetResponse[] | null>(null);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [ignored, setIgnored] = useState<string[]>([]);
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [reasons, setReasons] = useState<Record<string, Reason>>({});
  const [failures, setFailures] = useState<Record<string, string>>({});

  const review: Review | { error: string } | null = useMemo(() => {
    if (!responses) return null;
    const sinceDate = new Date(`${since}T00:00:00Z`);
    if (Number.isNaN(sinceDate.getTime())) return { error: "Pick the date the form round started." };
    return buildReview(members, responses, { since: sinceDate, assignments });
  }, [members, responses, since, assignments]);

  function onReview() {
    const parsed = parseContinuedSheet(text);
    setParseErrors(parsed.errors);
    setAssignments({});
    setIgnored([]);
    setTicks({});
    setReasons({});
    setFailures({});
    setResponses(parsed.errors.length === 0 ? parsed.responses : null);
  }

  async function onFile(file: File | undefined) {
    if (file) setText(await file.text());
  }

  const ok = review && !("error" in review) ? review : null;
  const isTicked = (row: ReviewRow, defaultOn: boolean) => ticks[row.member.id] ?? defaultOn;
  const picked = ok
    ? [
        ...ok.notContinuing.filter((r) => isTicked(r, true)),
        ...ok.needsLook.filter((r) => isTicked(r, false)),
      ]
    : [];
  const missingReason = picked.filter((r) => !reasons[r.member.id]).length;
  const canArchive = picked.length > 0 && missingReason === 0 && !isPending;

  function setAllReasons(reason: Reason) {
    setReasons((prev) => ({ ...prev, ...Object.fromEntries(picked.map((r) => [r.member.id, reason])) }));
  }

  async function onArchive() {
    const n = picked.length;
    const sure = await confirm({
      title: `Archive ${n} member${n === 1 ? "" : "s"}?`,
      description: "Moves them to Archived (or Alumni if they graduated), removes them from this quarter's teams and clears their open tasks.",
      confirmLabel: `Archive ${n} member${n === 1 ? "" : "s"}`,
    });
    if (!sure) return;
    startTransition(async () => {
      const res = await archiveContinuedMembers(picked.map((r) => ({ userId: r.member.id, reason: reasons[r.member.id] })));
      if (res.error) {
        toast.error(res.error);
        return;
      }
      const failed = res.results.filter((x) => x.error);
      setFailures(Object.fromEntries(failed.map((x) => [x.userId, x.error as string])));
      const done = res.results.length - failed.length;
      if (done > 0) toast.success(`${done} member${done === 1 ? "" : "s"} archived.`);
      if (failed.length > 0) toast.error(`${failed.length} couldn't be archived. See the list.`);
      router.refresh();
    });
  }

  const memberRow = (row: ReviewRow, defaultOn: boolean) => {
    const id = row.member.id;
    const checked = isTicked(row, defaultOn);
    return (
      <li key={id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3 last:border-b-0">
        <Checkbox checked={checked} onCheckedChange={(v) => setTicks((p) => ({ ...p, [id]: v === true }))} aria-label={`Archive ${row.member.name}`} />
        <div className="min-w-0 flex-1 basis-56">
          <p className="break-words font-semibold">{row.member.name}</p>
          <p className="text-sm text-muted-foreground">{roleLabel(row.member.role)}</p>
          {row.response?.comment && <p className="mt-1 break-words text-sm text-muted-foreground">“{row.response.comment}”</p>}
          {failures[id] && <p className="mt-1 break-words text-sm text-destructive">{failures[id]}</p>}
        </div>
        {row.reason && <Badge variant={WHY[row.reason].variant}>{WHY[row.reason].label}</Badge>}
        <ReasonSelect value={reasons[id] ?? null} onChange={(v) => setReasons((p) => ({ ...p, [id]: v }))} label={`Reason for ${row.member.name}`} />
      </li>
    );
  };

  const list = "max-h-[60dvh] overflow-auto rounded-[18px] border border-border bg-card";
  const rowsWithoutResponse = ok ? [...ok.notContinuing, ...ok.needsLook, ...ok.continuing].filter((r) => !r.response) : [];

  return (
    <div className="space-y-6 pt-4">
      {confirmDialog}
      <div className="max-w-3xl space-y-4 rounded-[22px] border border-border bg-card p-6">
        <div className="rounded-[18px] bg-accent px-4 py-3 text-sm text-accent-foreground">
          <p className="font-semibold">Run this after the quarter closes.</p>
          <p>Archiving takes people off their current-quarter team and clears their open tasks.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="continuing-paste" className="text-sm font-semibold">
            Paste the form responses (copied from Google Sheets, header row included)
          </label>
          <Textarea id="continuing-paste" value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="Timestamp&#9;Email Address&#9;Name&#9;Are you planning to continue…" />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label htmlFor="continuing-since" className="text-sm font-semibold">
              Count responses from
            </label>
            <Input id="continuing-since" type="date" value={since} onChange={(e) => setSince(e.target.value)} className="w-44" />
          </div>
          <input ref={fileRef} type="file" accept=".csv,.tsv,text/csv" className="sr-only" aria-label="Upload a CSV" onChange={(e) => onFile(e.target.files?.[0])} />
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
            Upload a CSV instead
          </Button>
          <Button type="button" variant="outline" onClick={onReview} disabled={!text.trim()}>
            Review responses
          </Button>
        </div>
        {parseErrors.length > 0 && (
          <ul className="max-h-40 space-y-1 overflow-auto text-sm text-destructive" role="alert">
            {parseErrors.map((e) => (
              <li key={e} className="break-words">{e}</li>
            ))}
          </ul>
        )}
        {review && "error" in review && (
          <p className="text-sm text-destructive" role="alert">
            {review.error}
          </p>
        )}
      </div>

      {ok && (
        <>
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl">Not continuing ({ok.notContinuing.length})</h2>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm text-muted-foreground">Set reason for all ticked</span>
                <ReasonSelect value={null} onChange={setAllReasons} label="Set reason for all ticked" />
              </div>
            </div>
            <ul className={list}>
              {ok.notContinuing.length === 0 ? <li className="px-4 py-6 text-center text-muted-foreground">No one to archive.</li> : ok.notContinuing.map((r) => memberRow(r, true))}
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl">Needs a look ({ok.needsLook.length})</h2>
            <p className="text-sm text-muted-foreground">Nothing here is ticked. Tick someone only if you mean to archive them.</p>
            <ul className={list}>
              {ok.needsLook.length === 0 ? <li className="px-4 py-6 text-center text-muted-foreground">Nothing needs a look.</li> : ok.needsLook.map((r) => memberRow(r, false))}
            </ul>
          </section>

          {ok.unmatched.filter((r) => !ignored.includes(r.key)).length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xl">Names that match no member ({ok.unmatched.filter((r) => !ignored.includes(r.key)).length})</h2>
              <p className="text-sm text-muted-foreground">Pick who each one is, or ignore the row.</p>
              <ul className={list}>
                {ok.unmatched
                  .filter((r) => !ignored.includes(r.key))
                  .map((r) => (
                    <li key={r.key} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3 last:border-b-0">
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="break-words font-semibold">{r.name}</p>
                        {r.comment && <p className="mt-1 break-words text-sm text-muted-foreground">“{r.comment}”</p>}
                      </div>
                      <Badge variant={r.answer === "yes" ? "ok" : r.answer === "no" ? "bad" : "warn"}>{r.answer === "yes" ? "Yes" : r.answer === "no" ? "No" : "Unclear"}</Badge>
                      <Select value={null} onValueChange={(id) => id && setAssignments((p) => ({ ...p, [r.key]: id }))}>
                        <SelectTrigger className="w-52" aria-label={`Who is ${r.name}?`}>
                          <SelectValue placeholder="Pick a member">{() => "Pick a member"}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {rowsWithoutResponse.map((row) => (
                            <SelectItem key={row.member.id} value={row.member.id}>
                              {row.member.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setIgnored((p) => [...p, r.key])}>
                        Ignore
                      </Button>
                    </li>
                  ))}
              </ul>
            </section>
          )}

          <section className="space-y-3">
            <details>
              <summary className="cursor-pointer text-xl font-bold">Continuing ({ok.continuing.length})</summary>
              <ul className={`${list} mt-3`}>
                {ok.continuing.map((r) => (
                  <li key={r.member.id} className="min-w-0 border-b border-border px-4 py-3 last:border-b-0">
                    <p className="break-words font-semibold">{r.member.name}</p>
                    <p className="text-sm text-muted-foreground">{roleLabel(r.member.role)}</p>
                    {r.response?.comment && <p className="mt-1 break-words text-sm text-muted-foreground">“{r.response.comment}”</p>}
                  </li>
                ))}
              </ul>
            </details>
          </section>

          <div className="flex flex-wrap items-center gap-4">
            <Button type="button" variant="destructive" size="lg" onClick={onArchive} disabled={!canArchive}>
              Archive {picked.length} member{picked.length === 1 ? "" : "s"}
            </Button>
            <p className="text-sm text-muted-foreground">
              {picked.length === 0
                ? "Tick the people to archive."
                : missingReason > 0
                  ? `Pick Graduated or Left for ${missingReason} ${missingReason === 1 ? "person" : "people"}.`
                  : "Each person gets the reason you picked."}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
