import { formatMoney } from "./money";

const HOW = (holder: string | null) => `Please send it by Venmo or Zelle${holder ? ` to ${holder}` : ""} and let us know.`;

/** One message for the group chat: who still owes what. */
export function buildGroupReminder(args: { collection: string; amountCents: number; names: string[]; holderName: string | null }): string {
  const names = [...args.names].sort((a, b) => a.localeCompare(b));
  if (names.length === 0) return `${args.collection} is all settled. Thank you, everyone!`;
  return [
    `Hi everyone! A quick reminder that ${args.collection} (${formatMoney(args.amountCents)} each) is still open for ${names.length} ${names.length === 1 ? "person" : "people"}:`,
    names.join(", ") + ".",
    `${HOW(args.holderName)} Thank you!`,
  ].join("\n");
}

/** A short direct message to one person. */
export function buildPersonReminder(args: { collection: string; amountCents: number; name: string; holderName: string | null }): string {
  const first = args.name.trim().split(/\s+/)[0] || "there";
  return `Hi ${first}! A quick reminder that ${args.collection} (${formatMoney(args.amountCents)}) is still open. ${HOW(args.holderName)} Thank you!`;
}
