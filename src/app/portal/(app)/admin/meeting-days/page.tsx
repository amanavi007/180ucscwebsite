import { redirect } from "next/navigation";

/** Meeting days moved into Setup > Quarters. Old bookmarks and emails land there. */
export default async function MeetingDaysRedirect({ searchParams }: { searchParams: Promise<{ quarter?: string }> }) {
  const { quarter } = await searchParams;
  redirect(`/portal/admin/quarters${quarter ? `?quarter=${encodeURIComponent(quarter)}` : ""}#meeting-days`);
}
