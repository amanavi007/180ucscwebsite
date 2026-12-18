import { describe, expect, it } from "vitest";
import { normalizeName, parseContinuedSheet } from "./continued-interest";

const HEADER = [
  "Timestamp",
  "Email Address",
  "Name",
  "Are you planning to continue with 180 DC UCSC next quarter? ",
  "Any additional comments/feedback?",
  '"Next quarter\'s projects will lean toward implementation.\n\nNote: implementation projects typically can require more time."',
  "Which client industries or project areas are you most interested in working on next quarter?",
].join("\t");

const row = (ts: string, name: string, answer: string, comment = "") =>
  [ts, "x@180dc.org", name, answer, comment, "Very interested", "Software Development / Engineering"].join("\t");

describe("normalizeName", () => {
  it("ignores case, spacing, accents and apostrophe style", () => {
    expect(normalizeName("  Ryan  D’mello ")).toBe(normalizeName("ryan d'mello"));
    expect(normalizeName("José")).toBe(normalizeName("jose"));
    expect(normalizeName("Ella Liang ")).toBe("ella liang");
  });
});

describe("parseContinuedSheet", () => {
  it("reads a tab-separated paste with a multi-line quoted header", () => {
    const text = [HEADER, row("12/4/2026 5:56:34", "Simrah Khan", "Yes"), row("12/5/2026 14:26:38", "Valmont Robyn", "No", "Taking a break")].join("\n");
    const { responses, errors } = parseContinuedSheet(text);
    expect(errors).toEqual([]);
    expect(responses).toHaveLength(2);
    expect(responses[0]).toMatchObject({ key: "row-1", name: "Simrah Khan", answer: "yes", comment: "" });
    expect(responses[0].at.toISOString()).toBe("2026-12-04T05:56:34.000Z");
    expect(responses[1]).toMatchObject({ name: "Valmont Robyn", answer: "no", comment: "Taking a break" });
  });

  it("normalizes stray spaces and case in the answer; other answers become 'other'", () => {
    const text = [HEADER, row("12/4/2026 1:00:00", "A One", "Yes "), row("12/4/2026 1:00:00", "B Two", "NO"), row("12/4/2026 1:00:00", "C Three", "Maybe")].join("\n");
    expect(parseContinuedSheet(text).responses.map((r) => r.answer)).toEqual(["yes", "no", "other"]);
  });

  it("reads the same data when comma-separated", () => {
    const csv = [
      'Timestamp,Name,"Are you planning to continue with 180 DC next quarter?",Any additional comments/feedback?',
      '12/4/2026 5:56:34,Simrah Khan,Yes,"Looking forward, thanks"',
    ].join("\n");
    const { responses, errors } = parseContinuedSheet(csv);
    expect(errors).toEqual([]);
    expect(responses[0]).toMatchObject({ name: "Simrah Khan", answer: "yes", comment: "Looking forward, thanks" });
  });

  it("reports a row whose timestamp can't be read", () => {
    const text = [HEADER, row("banana", "Simrah Khan", "Yes")].join("\n");
    const { responses, errors } = parseContinuedSheet(text);
    expect(responses).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Row 1");
  });

  it("errors when the columns can't be found, and on empty input", () => {
    expect(parseContinuedSheet("foo\tbar\n1\t2").errors).toContain("Couldn't find the Name, Timestamp and continue columns.");
    expect(parseContinuedSheet("   ").errors.length).toBeGreaterThan(0);
  });

  it("skips blank names without an error", () => {
    const text = [HEADER, row("12/4/2026 1:00:00", "", "Yes")].join("\n");
    const { responses, errors } = parseContinuedSheet(text);
    expect(responses).toEqual([]);
    expect(errors).toEqual([]);
  });
});
