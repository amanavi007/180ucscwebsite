import Link from "next/link";
import { format } from "date-fns";
import { getAttendanceHistory } from "@/lib/data/attendance";
import { getMeetingDatesForQuarter } from "@/lib/data/meeting-dates";
import { getOrgTodayDateString } from "@/lib/date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** The project's recent meetings and who was marked absent or late. Only the project manager marks attendance; everyone else reads it. */
export async function MeetingsCard({
  projectId,
  quarterId,
  canMark,
}: {
  projectId: string;
  quarterId: string;
  canMark: boolean;
}) {
  const today = getOrgTodayDateString();
  const [dates, history] = await Promise.all([getMeetingDatesForQuarter(quarterId), getAttendanceHistory(projectId)]);
  const byDate = new Map(history.map((h) => [h.date, h]));
  const recent = dates.filter((d) => d <= today).slice(-5).reverse();

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3">
        <CardTitle>Recent meetings</CardTitle>
        {canMark && (
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/portal/attendance?team=${projectId}`}>Mark attendance</Link>} />
        )}
      </CardHeader>
      <CardContent>
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">No meetings yet. They appear after the first meeting day.</p>
        ) : (
          <ul className="divide-y">
            {recent.map((date) => {
              const row = byDate.get(date);
              const away = row ? row.excused + row.unexcused : 0;
              return (
                <li key={date} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="font-semibold">{format(new Date(`${date}T12:00:00`), "EEEE, MMM d")}</span>
                  {row ? (
                    <span className="text-muted-foreground">
                      {away === 0 && row.tardy === 0
                        ? "Everyone was there"
                        : [away > 0 ? `${away} absent` : null, row.tardy > 0 ? `${row.tardy} late` : null].filter(Boolean).join(", ")}
                    </span>
                  ) : (
                    <Badge variant="warn">Not marked</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
