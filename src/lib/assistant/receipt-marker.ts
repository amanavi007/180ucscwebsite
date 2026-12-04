/** A receipt dropped into the assistant travels as plain text, so the chat API stays text-only: [receipt:<path>|<name>|<bytes>]. */
export interface ReceiptMarker {
  path: string;
  name: string;
  size: number;
}

const MARKER = /\[receipt:([0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|pdf))\|([^|\]]{1,120})\|(\d{1,8})\]/g;

export function receiptMarker(r: ReceiptMarker): string {
  return `[receipt:${r.path}|${r.name.replace(/[|\][]/g, "").slice(0, 120) || "receipt"}|${Math.round(r.size)}]`;
}

/** Splits a message into the words to show and the receipts it carries. */
export function parseReceiptMarkers(text: string): { text: string; receipts: ReceiptMarker[] } {
  const receipts = [...text.matchAll(MARKER)].map((m) => ({ path: m[1], name: m[2], size: Number(m[3]) }));
  return { text: text.replace(MARKER, "").replace(/\s+/g, " ").trim(), receipts };
}

/** The message sent when receipts are dropped: a plain instruction plus one marker each, then anything the user typed. */
export function receiptMessage(receipts: ReceiptMarker[], extra: string): string {
  const intro = receipts.length === 1 ? "Log this receipt to the ledger." : `Log these ${receipts.length} receipts to the ledger.`;
  return [intro, extra.trim(), receipts.map(receiptMarker).join(" ")].filter(Boolean).join(" ");
}
