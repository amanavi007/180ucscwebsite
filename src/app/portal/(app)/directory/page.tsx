import type { Metadata } from "next";
import { getDirectory } from "@/lib/data/directory";
import { getAlumni } from "@/lib/data/alumni";
import { getApprovedPhotoUrls } from "@/lib/data/team-page";
import { getActiveQuarter } from "@/lib/data/quarters";
import { getQuarterLeads } from "@/lib/data/quarter-leads";
import { getCurrentProfile } from "@/lib/data/profile";
import { getQuarterAttendanceRates } from "@/lib/data/attendance";
import { getAttendanceAlertThreshold } from "@/lib/data/org-settings";
import type { AttendanceRateResult } from "@/lib/attendance";
import { isExec, quarterRole } from "@/lib/auth/roles";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/url-tabs";
import { PageHeader } from "@/components/page-header";
import { DirectoryView } from "./directory-view";
import { AlumniView } from "./alumni-view";

export const metadata: Metadata = { title: "Directory" };

export default async function DirectoryPage() {
  const [profile, activeQuarter] = await Promise.all([getCurrentProfile(), getActiveQuarter()]);
  const [directoryRows, alumni, photos, leads] = await Promise.all([
    getDirectory(activeQuarter?.id ?? null),
    getAlumni(),
    getApprovedPhotoUrls(),
    activeQuarter ? getQuarterLeads(activeQuarter.id) : Promise.resolve(null),
  ]);
  // PM and SC are quarter roles: show them only for people who lead a team this quarter.
  const rows = leads ? directoryRows.map((r) => ({ ...r, role: quarterRole(r.role, leads[r.user_id]) })) : directoryRows;
  const exec = isExec(profile.role);

  // Attendance rate is Exec-only, per the org's permission model.
  const [rates, attendanceThreshold]: [Record<string, AttendanceRateResult> | undefined, number] =
    exec && activeQuarter
      ? await Promise.all([
          getQuarterAttendanceRates(activeQuarter.id, rows),
          getAttendanceAlertThreshold(exec),
        ])
      : [undefined, 0.8];

  return (
    <div className="space-y-6">
      <PageHeader title="Directory" description={`Every member and their current team${activeQuarter ? ` · ${activeQuarter.name}` : ""}.`} />

      <UrlTabs values={["roster", "alumni"]} fallback="roster">
        <TabsList>
          <TabsTrigger value="roster">Roster</TabsTrigger>
          <TabsTrigger value="alumni">Alumni ({alumni.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="roster">
          <DirectoryView rows={rows} meId={profile.id} rates={rates} attendanceThreshold={attendanceThreshold} photos={photos} />
        </TabsContent>
        <TabsContent value="alumni">
          <AlumniView alumni={alumni} />
        </TabsContent>
      </UrlTabs>
    </div>
  );
}
