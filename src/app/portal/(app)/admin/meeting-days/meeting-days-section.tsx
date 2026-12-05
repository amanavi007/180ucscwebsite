import { getMeetingDatesForQuarter } from "@/lib/data/meeting-dates";
import { getMeetingTime } from "@/lib/data/meeting-time";
import { formatMeetingTime } from "@/lib/meeting-time";
import { MeetingTimeCard } from "./meeting-time-card";
import { MeetingDaysCalendar } from "./meeting-days-calendar";

/** Meeting days and the meeting time for one quarter. Shown at the bottom of Setup > Quarters. */
export async function MeetingDaysSection({
  quarter,
}: {
  quarter: { id: string; name: string; start_date: string; end_date: string };
}) {
  const [initialDates, meetingTime] = await Promise.all([getMeetingDatesForQuarter(quarter.id), getMeetingTime()]);
  return (
    <section id="meeting-days" aria-labelledby="meeting-days-h" className="scroll-mt-6 space-y-4">
      <div>
        <h2 id="meeting-days-h" className="text-xl">
          Meeting days
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{quarter.name} · the days that count as a meeting for attendance.</p>
      </div>
      <MeetingTimeCard time={meetingTime} />
      <MeetingDaysCalendar
        key={quarter.id}
        quarterId={quarter.id}
        quarterStartDate={quarter.start_date}
        quarterEndDate={quarter.end_date}
        initialDates={initialDates}
        timeLabel={formatMeetingTime(meetingTime)}
      />
    </section>
  );
}
