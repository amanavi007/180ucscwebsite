import type { ReceiptFileRef } from "@/actions/finance";
import { createClient } from "@/lib/supabase/client";
import { photoDateOf } from "./photo-date";
import { prepareReceiptFile } from "./receipt-file";

/** Client-only: shrinks a photo or PDF and uploads it to the private receipts bucket. Throws a plain-language Error. */
export async function uploadReceiptFile(file: File): Promise<ReceiptFileRef & { taken_on: string | null; preview_url: string | null }> {
  const taken_on = await photoDateOf(file); // shrinking the photo drops its metadata, so read the date first
  const prepared = await prepareReceiptFile(file);
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("You're signed out. Sign in again.");
  const path = `${auth.user.id}/${crypto.randomUUID()}.${prepared.ext}`;
  const { error } = await supabase.storage.from("finance-receipts").upload(path, prepared.blob, { contentType: prepared.mime });
  if (error) throw new Error("Couldn't upload the receipt. Try again.");
  return { path, file_name: prepared.name, mime: prepared.mime, size_bytes: prepared.blob.size, taken_on, preview_url: prepared.mime === "application/pdf" ? null : URL.createObjectURL(prepared.blob) };
}

/** Client-only: removes receipts that were uploaded but never sent, so abandoned attachments don't pile up. Best effort, never throws. */
export async function deleteUploadedReceipts(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await createClient().storage.from("finance-receipts").remove(paths);
  } catch {
    /* an orphan is harmless; the next one is tried again */
  }
}
