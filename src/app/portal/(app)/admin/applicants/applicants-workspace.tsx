"use client";

import { useState } from "react";
import { useUrlTab } from "@/components/url-tabs";
import { ChevronDown, FileSpreadsheet, FileUp, UserPlus } from "lucide-react";
import type { ApplicantRow, MergeLogRow, RecruitCategory, RecruitEvent } from "@/lib/data/recruit";
import type { AttendanceData } from "@/lib/data/recruit-import";
import type { ScoringBundle } from "@/lib/data/recruit-scoring";
import type { DuplicatePair } from "@/lib/recruit-matching";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AddApplicantDialog } from "./add-applicant-dialog";
import { ApplicantPanel } from "./applicant-panel";
import { ApplicantsView } from "./applicants-view";
import { AttendanceView } from "./attendance-view";
import { DuplicatesView } from "./duplicates-view";
import { GivePointsDialog } from "./give-points-dialog";
import { HowItWorks } from "./how-it-works";
import { ImportApplicationsDialog } from "./import-applications-dialog";
import { ImportDialog } from "./import-dialog";

export function ApplicantsWorkspace({
  quarterId,
  quarterName,
  rows,
  categories,
  events,
  pairs,
  merges,
  attendance,
  scoring,
  invitedEmails,
  bookedEmails,
  existingOrgEmails,
}: {
  quarterId: string;
  quarterName: string;
  rows: ApplicantRow[];
  categories: RecruitCategory[];
  events: RecruitEvent[];
  pairs: DuplicatePair[];
  merges: MergeLogRow[];
  attendance: AttendanceData;
  scoring: ScoringBundle;
  /** Lowercased emails already on the interview invite list. */
  invitedEmails: string[];
  /** Lowercased emails with a confirmed interview booking. */
  bookedEmails: string[];
  existingOrgEmails: string[];
}) {
  // Info sessions and possible duplicates are sections of this view, opened from the Needs you strip.
  const [section, setSection] = useUrlTab(["info-sessions", "duplicates"], "list", "section");
  const [addOpen, setAddOpen] = useState(false);
  const [importApplicationsOpen, setImportApplicationsOpen] = useState(false);
  const [importAttendanceOpen, setImportAttendanceOpen] = useState(false);
  const applicantNames = Object.fromEntries(rows.map((r) => [r.id, r.name]));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [givingId, setGivingId] = useState<string | null>(null);
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const giving = rows.find((r) => r.id === givingId) ?? null;

  const reviewStatus = Object.fromEntries(scoring.dashboard.applicants.map((a) => [a.id, a.state]));

  const withoutApplication = rows.filter((r) => !r.hasApplication).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl leading-tight">Applicants</h1>
          <p className="mt-1.5 flex items-center gap-1 text-sm text-muted-foreground">
            {quarterName} · {rows.length - withoutApplication} applicant{rows.length - withoutApplication === 1 ? "" : "s"}
            <HowItWorks />
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button size="lg">
                Add applicants
                <ChevronDown />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuItem onClick={() => setAddOpen(true)}>
              <UserPlus />
              Add one person
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setImportApplicationsOpen(true)}>
              <FileSpreadsheet />
              Import applications
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setImportAttendanceOpen(true)}>
              <FileUp />
              Import an attendance list
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {section === "list" && (
        <ApplicantsView
          quarterId={quarterId}
          rows={rows}
          categories={categories}
          events={events}
          duplicateCount={pairs.length}
          toMarkCount={attendance.toMark.length}
          onReviewDuplicates={() => setSection("duplicates")}
          onReviewAttendance={() => setSection("info-sessions")}
          onSelect={setSelectedId}
          reviewStatus={reviewStatus}
          summaries={scoring.summaries}
          disagreementThreshold={scoring.settings.disagreementThreshold}
          interviewCutoff={scoring.settings.interviewCutoff}
          invitedEmails={invitedEmails}
          bookedEmails={bookedEmails}
          existingOrgEmails={existingOrgEmails}
          onAdd={() => setAddOpen(true)}
        />
      )}
      {section === "info-sessions" && (
        <div className="space-y-4">
          <Button variant="ghost" size="sm" onClick={() => setSection("list")}>
            ← Back to applicants
          </Button>
          <AttendanceView quarterId={quarterId} data={attendance} applicantNames={applicantNames} />
        </div>
      )}
      {section === "duplicates" && (
        <div className="space-y-4">
          <Button variant="ghost" size="sm" onClick={() => setSection("list")}>
            ← Back to applicants
          </Button>
          <DuplicatesView rows={rows} pairs={pairs} merges={merges} />
        </div>
      )}

      <AddApplicantDialog quarterId={quarterId} open={addOpen} onOpenChange={setAddOpen} />
      <ImportApplicationsDialog quarterId={quarterId} open={importApplicationsOpen} onOpenChange={setImportApplicationsOpen} />
      <ImportDialog
        quarterId={quarterId}
        categories={categories}
        events={events}
        open={importAttendanceOpen}
        onOpenChange={setImportAttendanceOpen}
      />
      <ApplicantPanel
        applicant={selected}
        onClose={() => setSelectedId(null)}
        onGivePoints={() => setGivingId(selectedId)}
        summaries={
          selected
            ? { resume: scoring.summaries.resume[selected.id], interview: scoring.summaries.interview[selected.id] }
            : {}
        }
        disagreementThreshold={scoring.settings.disagreementThreshold}
      />
      <GivePointsDialog
        applicant={giving}
        categories={categories}
        events={events}
        onOpenChange={(open) => !open && setGivingId(null)}
      />
    </div>
  );
}
