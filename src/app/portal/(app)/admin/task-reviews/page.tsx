import { redirect } from "next/navigation";

/** Old address: this view now lives in the Projects place. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const key of []) {
    const v = sp[key];
    if (typeof v === "string") qs.set(key, v);
  }
  redirect(`/portal/admin/projects/reviews${qs.size ? `?${qs}` : ""}`);
}
