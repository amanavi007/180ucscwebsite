"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  makeJcsConsultants,
  matchJcChapterEmails,
  removeOnboardingJc,
  removeOnboardingJcs,
  restoreOnboardingJc,
  sendJcWelcomeEmails,
  sendWelcomePreview,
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

  async function welcomeSelected() {
    const picked = rows.filter((r) => selected.has(r.jc.id) && r.jc.promotedAt);
    if (picked.length === 0) {
      toast.error("Make them consultants first, then send the welcome email.");
      return;
    }
    const again = picked.filter((r) => r.jc.welcomedAt).length;
    const ok = await confirm({
      title: `Email ${picked.length} ${picked.length === 1 ? "consultant" : "consultants"}?`,
      description: `Sends the Consultant offer with their 180DC login, the interest form and next steps${again ? ` (${again} already got it and will get it again)` : ""}. It goes to the UCSC email on the roster.`,
      confirmLabel: "Send welcome email",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await sendJcWelcomeEmails(picked.map((r) => r.jc.id));
      if (result.error) toast.error(result.error);
      else {
        if (result.sent) toast.success(`Welcome email sent to ${result.sent}.`);
        if (result.failed?.length) toast.error(result.failed.slice(0, 3).map((f) => `${f.name}: ${f.message}`).join(" "));
      }
    });
  }

  function sendPreview() {
    startTransition(async () => {
      const result = await sendWelcomePreview();
      if (result.error) toast.error(result.error);
      else toast.success("Preview sent to your email.");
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
                      <Badge variant="ok">{jc.welcomedAt ? "Consultant · emailed" : "Consultant"}</Badge>
                      <span className="text-[13px] text-muted-foreground">{jc.chapterEmail}</span>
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
