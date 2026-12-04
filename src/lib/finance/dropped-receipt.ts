/** A receipt dropped anywhere in Finance waits here until the Add entry form opens and picks it up. */
let waiting: File | null = null;

export const RECEIPT_DROPPED_EVENT = "finance:receipt-dropped";

export function holdDroppedReceipt(file: File) {
  waiting = file;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(RECEIPT_DROPPED_EVENT));
}

export function takeDroppedReceipt(): File | null {
  const file = waiting;
  waiting = null;
  return file;
}

/** Photos and PDFs only; anything else dragged in is ignored. */
export function isReceiptFile(file: File): boolean {
  return file.type.startsWith("image/") || file.type === "application/pdf" || /\.(heic|heif|pdf|jpe?g|png|webp)$/i.test(file.name);
}
