import type { Metadata } from "next";
import { getQuarters } from "@/lib/data/quarters";
import { defaultQuarterId, resolveQuarterId } from "@/lib/admin-nav";
import { getCurrentProfile } from "@/lib/data/profile";
import { getScoringBundle } from "@/lib/data/recruit-scoring";
import { DEFAULT_RESEARCH_PROMPTS } from "@/lib/interview-guide";
import { getInterviewWorkspace, type InterviewWorkspace } from "@/lib/data/interview-sessions";
import { getOrgTodayDateString } from "@/lib/date";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ReviewProgressView } from "../review-progress-view";
import { ScoringView } from "../scoring-view";

export const metadata: Metadata = { title: "Admin · Scoring" };

export default async function ScoringPage({ searchParams }: { searchParams: Promise<{ quarter?: string }> }) {
  const [{ quarter }, quarters] = await Promise.all([searchParams, getQuarters()]);
  const quarterId = resolveQuarterId(quarter, quarters, defaultQuarterId(quarters));

  if (!quarterId) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="font-medium">There&apos;s no quarter yet</p>
          <p className="text-sm text-muted-foreground">Scoring belongs to a quarter. Create one under Setup, then come back.</p>
        </CardContent>
      </Card>
    );
  }

  const profile = await getCurrentProfile();
  const [scoring, interviews] = await Promise.all([
    getScoringBundle(quarterId, profile.id),
    // The interview workspace is new; if its tables aren't there yet, scoring should still load.
    getInterviewWorkspace(quarterId, profile.id, getOrgTodayDateString()).catch((error): InterviewWorkspace => {
      console.error("Interview workspace failed:", error);
      return { rows: [], pickable: [], today: getOrgTodayDateString(), researchPrompts: DEFAULT_RESEARCH_PROMPTS };
    }),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader title="Scoring" description="Score the applicants assigned to you and see how the team is doing." />
      <section aria-labelledby="yours-heading" className="space-y-4">
        <h2 id="yours-heading" className="text-2xl leading-tight">
          Yours to score
        </h2>
        <ScoringView stages={scoring.stages} interviews={interviews} />
      </section>
      <section aria-labelledby="progress-heading" className="space-y-4">
        <h2 id="progress-heading" className="text-2xl leading-tight">
          Team progress
        </h2>
        <ReviewProgressView
          quarterId={quarterId}
          dashboard={scoring.dashboard}
          setup={scoring.reviewSetup}
          insights={scoring.stages.resume.reviewers}
          minN={scoring.settings.normalizeMinN}
        />
      </section>
    </div>
  );
}
