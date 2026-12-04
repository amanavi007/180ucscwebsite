import type { ReceiptFileRef } from "@/actions/finance";
import { createClient } from "@/lib/supabase/client";
import { prepareReceiptFile } from "./receipt-file";

/** Client-only: shrinks a photo or PDF and uploads it to the private receipts bucket. Throws a plain-language Error. */
export async function uploadReceiptFile(file: File): Promise<ReceiptFileRef> {
  const prepared = await prepareReceiptFile(file);
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("You're signed out. Sign in again.");
  const path = `${auth.user.id}/${crypto.randomUUID()}.${prepared.ext}`;
  const { error } = await supabase.storage.from("finance-receipts").upload(path, prepared.blob, { contentType: prepared.mime });
  if (error) throw new Error("Couldn't upload the receipt. Try again.");
  return { path, file_name: prepared.name, mime: prepared.mime, size_bytes: prepared.blob.size };
}
