import { getAllAvailability, getAllBookings, getAllSlots, getCoffeeChatBookingOpen } from "@/lib/data/coffee-chat";
import {
  getInterviewAdminSettings,
  getInterviewAvailability,
  getInterviewBookings,
  getInterviewSlots,
  getInvitees,
} from "@/lib/data/interview";
import {
  getClientMeetingAvailability,
  getClientMeetingBookings,
  getClientMeetingExecOptions,
  getClientMeetingSettings,
  getClientMeetingSlots,
} from "@/lib/data/client-meeting";
import { calendarFeedPath } from "@/lib/calendar-feed";
import { getCurrentProfile } from "@/lib/data/profile";
import { getOrgTodayDateString } from "@/lib/date";
import { SchedulingWorkspace, type SchedulingScope } from "./scheduling-workspace";

/** One area failing should not take the whole page down: it is logged and treated as empty. */
async function orFallback<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    console.error("Scheduling source failed:", error);
    return fallback;
  }
}

/** The agenda for one job: recruiting (coffee chats and interviews) or client calls. */
export async function SchedulingPageFor({ scope }: { scope: SchedulingScope }) {
  const profile = await getCurrentProfile();
  const [
    coffeeSlots,
    coffeeBookings,
    coffeeAvailability,
    coffeeBookingOpen,
    interviewSlots,
    interviewBookings,
    interviewAvailability,
    invitees,
    interviewSettings,
    clientSlots,
    clientBookings,
    clientAvailability,
    clientSettings,
    clientExecOptions,
  ] = await Promise.all([
    orFallback(getAllSlots(), []),
    orFallback(getAllBookings(), []),
    orFallback(getAllAvailability(), []),
    orFallback(getCoffeeChatBookingOpen(), true),
    orFallback(getInterviewSlots(), []),
    orFallback(getInterviewBookings(), []),
    orFallback(getInterviewAvailability(), []),
    orFallback(getInvitees(), []),
    orFallback(getInterviewAdminSettings(), { bookingOpen: false, slotMinutes: 30, windowStart: null, windowEnd: null }),
    orFallback(getClientMeetingSlots(), []),
    orFallback(getClientMeetingBookings(), []),
    orFallback(getClientMeetingAvailability(), []),
    orFallback(getClientMeetingSettings(), { bookingOpen: false, slotMinutes: 30, panelExecIds: [] as string[] }),
    orFallback(getClientMeetingExecOptions(), []),
  ]);

  return (
    <SchedulingWorkspace
      today={getOrgTodayDateString()}
      currentExecId={profile.id}
      scope={scope}
      isSuperAdmin={profile.role === "director_of_projects"}
      feedUrl={`${process.env.NEXT_PUBLIC_SITE_URL}${calendarFeedPath(profile.id)}`}
      coffee={{ slots: coffeeSlots, bookings: coffeeBookings, availability: coffeeAvailability, bookingOpen: coffeeBookingOpen }}
      interviews={{
        slots: interviewSlots,
        bookings: interviewBookings,
        availability: interviewAvailability,
        invitees,
        bookingOpen: interviewSettings.bookingOpen,
        windowStart: interviewSettings.windowStart,
        windowEnd: interviewSettings.windowEnd,
      }}
      clients={{
        slots: clientSlots,
        bookings: clientBookings,
        availability: clientAvailability,
        bookingOpen: clientSettings.bookingOpen,
        panelExecIds: clientSettings.panelExecIds,
        execOptions: clientExecOptions,
      }}
    />
  );
}
