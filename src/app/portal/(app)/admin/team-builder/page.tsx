import { redirect } from "next/navigation";

/** Old address: this view now lives in the Projects place. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const key of ["quarter", "plan"]) {
    const v = sp[key];
    if (typeof v === "string") qs.set(key, v);
  }
  redirect(`/portal/admin/projects/teams${qs.size ? `?${qs}` : ""}`);
}
