"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  makeJcsConsultants,
  matchJcChapterEmails,
  removeOnboardingJc,
  removeOnboardingJcs,
  restoreOnboardingJc,
  cancelJcWelcomeSchedule,
  scheduleJcWelcomeEmails,
  sendJcWelcomeEmails,
  sendWelcomePreview,
  sendWelcomePreviewForJc,
  setJcChapterEmail,
} from "@/actions/jc-onboarding";
import type { OnboardingData } from "@/lib/data/onboarding";
import {
  computeOnboardingStats,
  onboardingFlagReasons,
  type OnboardingThresholds,
} from "@/lib/onboarding-attendance";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PersonAvatar } from "@/components/person-avatar";
import { isValidUcscEmail } from "@/lib/coffee-chat";
import { useConfirm } from "@/components/confirm-dialog";
import { Label } from "@/components/ui/label";
import { ORG_TIME_ZONE, formatOrgDate } from "@/lib/date";

/** "Tue, Dec 8, 9:00 AM" in Pacific time, however the exec's laptop is set. */
function formatSendAt(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: ORG_TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

interface WelcomeTarget {
  ids: string[];
  /** How many of them already got the email. */
  again: number;
}

function WelcomeDialog({ target, onClose, onDone }: { target: WelcomeTarget | null; onClose: () => void; onDone: () => void }) {
  const [later, setLater] = useState(false);
  const [date, setDate] = useState(() => formatOrgDate(new Date(Date.now() + 24 * 60 * 60 * 1000)));
  const [time, setTime] = useState("09:00");
  const [pending, startTransition] = useTransition();
  const count = target?.ids.length ?? 0;

  function submit() {
    if (!target) return;
    startTransition(async () => {
      if (later) {
        const result = await scheduleJcWelcomeEmails(target.ids, date, time);
        if (result.error) {
          toast.error(result.error);
          return;
        }
        toast.success(`Welcome email scheduled for ${result.scheduled}.${result.skipped ? ` ${result.skipped} skipped (not consultants yet).` : ""}`);
      } else {
        const result = await sendJcWelcomeEmails(target.ids);
        if (result.error) {
          toast.error(result.error);
          return;
        }
        if (result.sent) toast.success(`Welcome email sent to ${result.sent}.`);
        if (result.failed?.length) toast.error(result.failed.slice(0, 3).map((f) => `${f.name}: ${f.message}`).join(" "));
      }
      onDone();
    });
  }

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Email {count} {count === 1 ? "consultant" : "consultants"}?
          </DialogTitle>
          <DialogDescription>
            Sends the Consultant offer with their 180DC login, the interest form and next steps
            {target?.again ? ` (${target.again} already got it and will get it again)` : ""}. It goes to the UCSC email on the
            roster.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox checked={later} onCheckedChange={(c) => setLater(c === true)} disabled={pending} />
            Send later
          </Label>
          {later && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-2">
                <Input type="date" aria-label="Send date" className="w-44" value={date} onChange={(e) => setDate(e.target.value)} disabled={pending} />
                <Input type="time" aria-label="Send time" className="w-36" value={time} onChange={(e) => setTime(e.target.value)} disabled={pending} />
              </div>
              <p className="text-[13px] text-muted-foreground">Pacific time. It goes out within about 30 minutes of this.</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending || (later && (!date || !time))}>
            {later ? "Schedule email" : "Send now"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChapterEmailInput({ id, value }: { id: string; value: string | null }) {
  const [text, setText] = useState(value ?? "");
  const [saved, setSaved] = useState(value ?? "");
  function save() {
    const next = text.trim().toLowerCase();
    if (next === saved) return;
    setJcChapterEmail(id, next).then((result) => {
      if (result.error) {
        toast.error(result.error);
        setText(saved);
      } else {
        setSaved(next);
        setText(next);
      }
    });
  }
  return (
    <Input
      aria-label="180DC email"
      className="h-8 w-56"
      placeholder="name@180dc.org"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

function PasteEmailsDialog({ quarterId, open, onOpenChange }: { quarterId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  function submit() {
    startTransition(async () => {
      const result = await matchJcChapterEmails(quarterId, text);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.matched} email${result.matched === 1 ? "" : "s"} filled in.`);
      if (result.unmatched?.length) {
        toast.error(`No match for: ${result.unmatched.slice(0, 3).join("; ")}${result.unmatched.length > 3 ? "…" : ""}`);
        setText(result.unmatched.join("\n"));
      } else {
        setText("");
        onOpenChange(false);
      }
    });
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Paste 180DC emails</DialogTitle>
          <DialogDescription>One per line: the JC&apos;s name as on the roster, then their @180dc.org address.</DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Names and 180DC emails"
          rows={8}
          className="max-h-64 overflow-auto"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Maya Chen, maya.chen@180dc.org"}
          disabled={pending}
        />
        <DialogFooter>
          <Button onClick={submit} disabled={pending || !text.trim()}>
            Fill in emails
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RosterTab({ data, thresholds, quarterId }: { data: OnboardingData; thresholds: OnboardingThresholds; quarterId: string }) {
  const [pending, startTransition] = useTransition();
  const [confirm, dialog] = useConfirm();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pasteOpen, setPasteOpen] = useState(false);
  const [welcomeTarget, setWelcomeTarget] = useState<WelcomeTarget | null>(null);

  const rows = useMemo(() => {
    const takenIds = new Set(data.meetings.filter((m) => m.taken).map((m) => m.id));
    return data.jcs
      .filter((j) => !j.removedAt)
      .map((j) => {
        const marks = data.marks.filter((m) => m.jcId === j.id && takenIds.has(m.meetingId)).map((m) => m.mark);
        const stats = computeOnboardingStats(marks);
        return { jc: j, stats, reasons: onboardingFlagReasons(stats, thresholds) };
      });
  }, [data, thresholds]);
  const removed = data.jcs.filter((j) => j.removedAt);

  async function remove(id: string, name: string) {
    const ok = await confirm({
      title: `Remove ${name}?`,
      description: "They leave the roster and future meetings. Their past attendance is kept, and you can restore them.",
      confirmLabel: "Remove",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await removeOnboardingJc(id);
      if (result.error) toast.error(result.error);
      else toast.success(`${name} removed.`);
    });
  }

  async function removeSelected() {
    const ids = rows.map((r) => r.jc.id).filter((id) => selected.has(id));
    if (ids.length === 0) return;
    const ok = await confirm({
      title: `Remove ${ids.length} ${ids.length === 1 ? "JC" : "JCs"}?`,
      description: "They leave the roster and future meetings. Past attendance is kept, and you can restore them.",
      confirmLabel: `Remove ${ids.length}`,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await removeOnboardingJcs(ids);
      if (result.error) toast.error(result.error);
      else {
        toast.success(`${result.removed} removed. Restore anyone from the Removed list below.`);
        setSelected(new Set());
      }
    });
  }

  async function promoteSelected() {
    const picked = rows.filter((r) => selected.has(r.jc.id) && !r.jc.promotedAt);
    if (picked.length === 0) {
      toast.error("Those JCs are already consultants.");
      return;
    }
    const ok = await confirm({
      title: `Make ${picked.length} ${picked.length === 1 ? "JC" : "JCs"} consultants?`,
      description:
        "Creates a portal account for each with their 180DC email and the default password (they reset it at first login). JCs with no 180DC email yet are skipped.",
      confirmLabel: `Make ${picked.length} consultants`,
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await makeJcsConsultants(picked.map((r) => r.jc.id));
      if (result.error) {
        toast.error(result.error);
        return;
      }
      const done = (result.created ?? 0) + (result.linked ?? 0);
      if (done > 0) toast.success(`${done} now consultant${done === 1 ? "" : "s"} with site access.`);
      if (result.failed?.length) {
        toast.error(result.failed.slice(0, 3).map((f) => `${f.name}: ${f.message}`).join(" "));
      }
      if (done > 0) setSelected(new Set());
    });
  }

  function welcomeSelected() {
    const picked = rows.filter((r) => selected.has(r.jc.id) && r.jc.promotedAt);
    if (picked.length === 0) {
      toast.error("Make them consultants first, then send the welcome email.");
      return;
    }
    setWelcomeTarget({ ids: picked.map((r) => r.jc.id), again: picked.filter((r) => r.jc.welcomedAt).length });
  }

  function cancelSchedule(id: string, name: string) {
    startTransition(async () => {
      const result = await cancelJcWelcomeSchedule([id]);
      if (result.error) toast.error(result.error);
      else toast.success(`Scheduled email for ${name} cancelled.`);
    });
  }

  function sendPreview() {
    startTransition(async () => {
      const result = await sendWelcomePreview();
      if (result.error) toast.error(result.error);
      else toast.success("Preview sent to your email.");
    });
  }

  function previewSelected() {
    const jc = rows.find((r) => selected.has(r.jc.id))?.jc;
    if (!jc) return;
    startTransition(async () => {
      const result = await sendWelcomePreviewForJc(jc.id);
      if (result.error) toast.error(result.error);
      else toast.success(`${jc.name}'s email sent to you. The subject shows where it would really go.`);
    });
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.jc.id));

  function restore(id: string, name: string) {
    startTransition(async () => {
      const result = await restoreOnboardingJc(id);
      if (result.error) toast.error(result.error);
      else toast.success(`${name} is back on the roster.`);
    });
  }

  if (rows.length === 0 && removed.length === 0) {
    return <p className="text-sm text-muted-foreground">No JCs yet. Use Add JCs to paste your list.</p>;
  }

  return (
    <div className="space-y-6">
      {dialog}
      <PasteEmailsDialog quarterId={quarterId} open={pasteOpen} onOpenChange={setPasteOpen} />
      <WelcomeDialog
        key={welcomeTarget?.ids.join() ?? "closed"}
        target={welcomeTarget}
        onClose={() => setWelcomeTarget(null)}
        onDone={() => setWelcomeTarget(null)}
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={pending} onClick={sendPreview}>
          Email me a preview
        </Button>
        <Button variant="outline" size="sm" onClick={() => setPasteOpen(true)}>
          Paste 180DC emails
        </Button>
      </div>
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-accent px-5 py-3 text-accent-foreground">
          <span className="text-sm font-semibold">{selected.size} selected</span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
            <Button size="sm" disabled={pending} onClick={promoteSelected}>
              Make consultants
            </Button>
            <Button variant="outline" size="sm" disabled={pending} onClick={welcomeSelected}>
              Send welcome email
            </Button>
            {selected.size === 1 && (
              <Button variant="outline" size="sm" disabled={pending} onClick={previewSelected}>
                Preview as this JC
              </Button>
            )}
            <Button variant="outline" size="sm" disabled={pending} onClick={removeSelected}>
              Remove selected
            </Button>
          </div>
        </div>
      )}
      <div className="overflow-x-auto rounded-[22px] border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Select all JCs"
                  checked={allSelected}
                  onCheckedChange={(checked) => setSelected(checked ? new Set(rows.map((r) => r.jc.id)) : new Set())}
                />
              </TableHead>
              <TableHead>JC</TableHead>
              <TableHead>180DC email</TableHead>
              <TableHead className="text-right">Present</TableHead>
              <TableHead className="text-right">Late</TableHead>
              <TableHead className="text-right">Excused</TableHead>
              <TableHead className="text-right">Unexcused</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ jc, stats, reasons }) => (
              <TableRow key={jc.id}>
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${jc.name}`}
                    checked={selected.has(jc.id)}
                    onCheckedChange={() => toggle(jc.id)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex min-w-0 items-center gap-3">
                    <PersonAvatar name={jc.name} />
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{jc.name}</div>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[13px] text-muted-foreground">{jc.email ?? "No email"}</span>
                        {!jc.email || !isValidUcscEmail(jc.email) ? (
                          <Badge variant="warn" title="The welcome email goes here. Edit the JC to add their @ucsc.edu address.">
                            Not UCSC
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  {jc.promotedAt ? (
                    <div className="flex flex-col items-start gap-0.5">
                      {jc.welcomeSendAt ? (
                        <Badge variant="info">Consultant · scheduled</Badge>
                      ) : jc.welcomeError ? (
                        <Badge variant="warn" title={jc.welcomeError}>
                          Consultant · email failed
                        </Badge>
                      ) : (
                        <Badge variant="ok">{jc.welcomedAt ? "Consultant · emailed" : "Consultant"}</Badge>
                      )}
                      <span className="text-[13px] text-muted-foreground">{jc.chapterEmail}</span>
                      {jc.welcomeSendAt && (
                        <span className="flex items-center gap-1 text-[13px] text-muted-foreground">
                          Sends {formatSendAt(jc.welcomeSendAt)}
                          <Button
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-[13px]"
                            disabled={pending}
                            onClick={() => cancelSchedule(jc.id, jc.name)}
                          >
                            Cancel
                          </Button>
                        </span>
                      )}
                      {!jc.welcomeSendAt && jc.welcomeError && (
                        <span className="max-w-56 truncate text-[13px] text-muted-foreground" title={jc.welcomeError}>
                          {jc.welcomeError}
                        </span>
                      )}
                    </div>
                  ) : (
                    <ChapterEmailInput id={jc.id} value={jc.chapterEmail} />
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{stats.present}</TableCell>
                <TableCell className="text-right tabular-nums">{stats.tardy}</TableCell>
                <TableCell className="text-right tabular-nums">{stats.excused}</TableCell>
                <TableCell className="text-right tabular-nums">{stats.unexcused}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {stats.rate === null ? "–" : `${Math.round(stats.rate * 100)}%`}
                </TableCell>
                <TableCell>
                  {stats.meetings === 0 ? (
                    <Badge variant="muted">No meetings yet</Badge>
                  ) : reasons.length > 0 ? (
                    <div className="flex flex-col items-start gap-0.5">
                      <Badge variant="bad">Flagged</Badge>
                      <span className="text-[13px] text-muted-foreground">{reasons.join(" · ")}</span>
                    </div>
                  ) : (
                    <Badge variant="ok">Good standing</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" disabled={pending} onClick={() => remove(jc.id, jc.name)}>
                    Remove
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {removed.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg">Removed</h2>
          <ul className="max-h-64 divide-y overflow-auto rounded-[18px] border bg-card">
            {removed.map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0 truncate">{j.name}</span>
                <Button variant="outline" size="sm" disabled={pending} onClick={() => restore(j.id, j.name)}>
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
