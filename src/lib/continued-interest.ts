import { parseCsvText } from "@/lib/csv-parse";

export type SheetAnswer = "yes" | "no" | "other";

export interface SheetResponse {
  /** "row-<n>": n is the 1-based data row, so an exec's manual match can point at one response. */
  key: string;
  name: string;
  answer: SheetAnswer;
  comment: string;
  at: Date;
}

/** Case, spacing, accents and apostrophe style never make two spellings of a name different. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’‘`´.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Google Forms stamps "M/D/YYYY H:mm:ss". Read as UTC so the date never shifts with the viewer's timezone. */
function parseTimestamp(text: string): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text.trim());
  if (!m) return null;
  const [month, day, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const [h, min, sec] = [Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)];
  if (month < 1 || month > 12 || day < 1 || day > 31 || h > 23 || min > 59 || sec > 59) return null;
  return new Date(Date.UTC(year, month - 1, day, h, min, sec));
}

function toAnswer(text: string): SheetAnswer {
  const a = text.trim().toLowerCase();
  return a === "yes" ? "yes" : a === "no" ? "no" : "other";
}

/** Reads the pasted form sheet (tab- or comma-separated) by header text, so column order doesn't matter. */
export function parseContinuedSheet(text: string): { responses: SheetResponse[]; errors: string[] } {
  if (!text.trim()) return { responses: [], errors: ["Paste the form responses first."] };
  const firstLine = text.split(/\r?\n/, 1)[0];
  const rows = parseCsvText(text, firstLine.includes("\t") ? "\t" : ",");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const timeCol = header.findIndex((h) => h.startsWith("timestamp"));
  const nameCol = header.indexOf("name");
  const answerCol = header.findIndex((h) => h.includes("continue"));
  const commentCol = header.findIndex((h) => h.includes("comment") || h.includes("feedback"));
  if (timeCol < 0 || nameCol < 0 || answerCol < 0) {
    return { responses: [], errors: ["Couldn't find the Name, Timestamp and continue columns."] };
  }

  const responses: SheetResponse[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((cells, i) => {
    const name = (cells[nameCol] ?? "").trim();
    if (!name) return;
    const at = parseTimestamp(cells[timeCol] ?? "");
    if (!at) {
      errors.push(`Row ${i + 1} (${name}): couldn't read the date "${(cells[timeCol] ?? "").trim()}".`);
      return;
    }
    responses.push({
      key: `row-${i + 1}`,
      name,
      answer: toAnswer(cells[answerCol] ?? ""),
      comment: commentCol >= 0 ? (cells[commentCol] ?? "").trim() : "",
      at,
    });
  });
  return { responses, errors };
}
