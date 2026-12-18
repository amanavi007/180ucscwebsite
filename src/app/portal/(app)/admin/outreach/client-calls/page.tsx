import type { Metadata } from "next";
import { SchedulingPageFor } from "../../scheduling/scheduling-page";

export const metadata: Metadata = { title: "Admin · Client calls" };

export default function ClientCallsPage() {
  return <SchedulingPageFor scope="clients" />;
}
