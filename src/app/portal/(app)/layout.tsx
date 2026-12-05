import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/data/profile";
import { computeTutorial, parseTutorialState } from "@/lib/tutorial";
import { AppShell } from "@/components/layout/app-shell";
import { isExec, ELEVATED_ROLES } from "@/lib/auth/roles";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await getCurrentProfile();

  // Proxy only does fast JWT checks; this DB-backed gate lives here instead,
  // reusing the profile row `getCurrentProfile()` already fetched.
  if (profile.must_reset_password) {
    redirect("/portal/force-password-reset");
  }

  const exec = isExec(profile.role);
  // Whether to welcome depends only on the saved state, so no extra queries on every page load. Home does the full read.
  const showWelcome = computeTutorial({
    state: parseTutorialState(profile.tutorial_state),
    profileSubmitted: false,
    profileApproved: false,
    hasTeam: false,
    now: new Date(),
  }).showWelcome;

  return (
    <AppShell
      name={profile.name}
      role={profile.role}
      isExec={exec}
      showWelcome={showWelcome}
      showAttendanceNotice={ELEVATED_ROLES.includes(profile.role) && profile.attendance_notice_seen_at === null}
    >
      {children}
    </AppShell>
  );
}
