import { redirect } from "next/navigation";

/** Collections moved into Finance > Owed. */
export default async function CollectionsRedirect({ searchParams }: { searchParams: Promise<{ quarter?: string }> }) {
  const { quarter } = await searchParams;
  redirect(`/portal/admin/finance/owed${quarter ? `?quarter=${encodeURIComponent(quarter)}` : ""}#collections`);
}
