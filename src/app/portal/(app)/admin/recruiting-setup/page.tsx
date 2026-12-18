import { redirect } from "next/navigation";

/** Old address: the rubric now lives in Recruiting. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const key of ["quarter", "section"]) {
    const v = sp[key];
    if (typeof v === "string") qs.set(key, v);
  }
  redirect(`/portal/admin/applicants/rubric${qs.size ? `?${qs}` : ""}`);
}
