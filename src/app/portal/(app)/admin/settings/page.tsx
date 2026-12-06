import type { Metadata } from "next";
import { getAttendanceAlertThreshold, getDefaultBulkPassword, getResearchPrompts, getWelcomeLinks } from "@/lib/data/org-settings";
import { getOnboardingThresholds } from "@/lib/data/onboarding";
import { getCurrentRubric } from "@/lib/data/prelim-review";
import { PageHeader } from "@/components/page-header";
import { SettingsPanel } from "../settings-panel";
import { RulesEditor } from "../review-rules/rules-editor";

export const metadata: Metadata = { title: "Admin · Settings" };

export default async function AdminSettingsPage() {
  const [attendanceThreshold, defaultPassword, researchPrompts, onboardingThresholds, doc, slides, welcomeLinks] = await Promise.all([
    getAttendanceAlertThreshold(true),
    getDefaultBulkPassword(),
    getResearchPrompts(),
    getOnboardingThresholds(),
    getCurrentRubric("doc"),
    getCurrentRubric("slides"),
    getWelcomeLinks(),
  ]);
  return (
    <div className="space-y-8">
      <PageHeader title="Settings" description="Alerts, defaults and the AI reviewer's rules for the whole chapter." />
      <SettingsPanel attendanceThreshold={attendanceThreshold} defaultPassword={defaultPassword} researchPrompts={researchPrompts} onboardingThresholds={onboardingThresholds} welcomeLinks={welcomeLinks} />
      <section id="review-rules" aria-labelledby="review-rules-h" className="scroll-mt-6 space-y-3">
        <div>
          <h2 id="review-rules-h" className="text-xl">
            AI review rules
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">What the prelim reviewer checks. Saving makes a new version; past reviews keep the version they used.</p>
        </div>
        <RulesEditor rubrics={{ doc, slides }} />
      </section>
    </div>
  );
}
