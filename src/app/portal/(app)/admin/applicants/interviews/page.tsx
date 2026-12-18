import type { Metadata } from "next";
import { SchedulingPageFor } from "../../scheduling/scheduling-page";

export const metadata: Metadata = { title: "Admin · Interviews" };

export default function InterviewsPage() {
  return <SchedulingPageFor scope="recruiting" />;
}
