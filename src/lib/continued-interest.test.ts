import { describe, expect, it } from "vitest";
import { buildReview, normalizeName, parseContinuedSheet, type ReviewMember, type SheetResponse } from "./continued-interest";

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


const SINCE = new Date(Date.UTC(2026, 11, 1));
const mem = (id: string, name: string, role: ReviewMember["role"] = "consultant"): ReviewMember => ({ id, name, role });
let n = 0;
const resp = (name: string, answer: SheetResponse["answer"], at: string, comment = ""): SheetResponse => ({
  key: `row-${++n}`,
  name,
  answer,
  comment,
  at: new Date(at),
});
const ids = (rows: { member: ReviewMember }[]) => rows.map((r) => r.member.id).sort();

describe("buildReview", () => {
  const members = [mem("1", "Simrah Khan"), mem("2", "Vivaan Vora"), mem("3", "Ryan D'mello"), mem("4", "Nikhil Pendse")];

  it("sends a member with only a September answer to not continuing: no response", () => {
    const r = buildReview(members, [resp("Simrah Khan", "yes", "2026-12-04T05:00:00Z"), resp("Nikhil Pendse", "yes", "2026-09-05T20:00:00Z")], { since: SINCE });
    if ("error" in r) throw new Error(r.error);
    expect(ids(r.continuing)).toEqual(["1"]);
    const nik = r.notContinuing.find((x) => x.member.id === "4");
    expect(nik?.reason).toBe("no-response");
    expect(nik?.response).toBeNull();
  });

  it("uses the latest response when someone answered twice", () => {
    const r = buildReview(members, [
      resp("Ryan D’mello", "yes", "2026-12-16T23:00:00Z"),
      resp("ryan d'mello", "no", "2026-12-17T13:00:00Z"),
      resp("Simrah Khan", "yes", "2026-12-04T05:00:00Z"),
    ], { since: SINCE });
    if ("error" in r) throw new Error(r.error);
    expect(r.notContinuing.find((x) => x.member.id === "3")?.reason).toBe("said-no");
  });

  it("counts a response exactly at the start date", () => {
    const r = buildReview(members, [resp("Simrah Khan", "yes", "2026-12-01T00:00:00Z")], { since: SINCE });
    if ("error" in r) throw new Error(r.error);
    expect(ids(r.continuing)).toEqual(["1"]);
  });

  it("protects execs: never in not continuing, whatever they answered", () => {
    const withExec = [...members, mem("5", "Pres Ident", "president")];
    for (const answers of [[], [resp("Pres Ident", "no", "2026-12-05T00:00:00Z")]]) {
      const r = buildReview(withExec, [resp("Simrah Khan", "yes", "2026-12-04T05:00:00Z"), ...answers], { since: SINCE });
      if ("error" in r) throw new Error(r.error);
      expect(r.needsLook.find((x) => x.member.id === "5")?.reason).toBe("exec");
      expect(ids(r.notContinuing)).not.toContain("5");
    }
    const yes = buildReview(withExec, [resp("Pres Ident", "yes", "2026-12-05T00:00:00Z")], { since: SINCE });
    if ("error" in yes) throw new Error(yes.error);
    expect(ids(yes.continuing)).toContain("5");
  });

  it("puts PMs and SCs with no response in needs a look, not consultants", () => {
    const team = [mem("6", "Pat Manager", "project_manager"), mem("7", "Sam Senior", "senior_consultant"), mem("8", "Cy Consultant")];
    const r = buildReview(team, [resp("Simrah Khan", "yes", "2026-12-04T05:00:00Z")], { since: SINCE });
    if ("error" in r) throw new Error(r.error);
    expect(r.needsLook.map((x) => [x.member.id, x.reason]).sort()).toEqual([["6", "no-response-lead"], ["7", "no-response-lead"]]);
    expect(ids(r.notContinuing)).toEqual(["8"]);
  });

  it("sends an answer that isn't yes or no to needs a look", () => {
    const r = buildReview(members, [resp("Simrah Khan", "other", "2026-12-04T05:00:00Z")], { since: SINCE });
    if ("error" in r) throw new Error(r.error);
    expect(r.needsLook.find((x) => x.member.id === "1")?.reason).toBe("unclear-answer");
  });

  it("never auto-matches two members who share a name", () => {
    const dup = [mem("9", "Alex Kim"), mem("10", "alex  kim")];
    const r = buildReview(dup, [resp("Alex Kim", "yes", "2026-12-04T05:00:00Z")], { since: SINCE });
    if ("error" in r) throw new Error(r.error);
    expect(r.needsLook.map((x) => x.reason)).toEqual(["shared-name", "shared-name"]);
    expect(r.continuing).toEqual([]);
  });

  it("lists unmatched names, and an assignment moves the member out of no response", () => {
    const rs = [resp("Simrah Khan", "yes", "2026-12-04T05:00:00Z"), resp("Vivaan V.", "yes", "2026-12-05T05:00:00Z")];
    const first = buildReview(members, rs, { since: SINCE });
    if ("error" in first) throw new Error(first.error);
    expect(first.unmatched.map((x) => x.name)).toEqual(["Vivaan V."]);
    expect(ids(first.notContinuing)).toContain("2");
    const second = buildReview(members, rs, { since: SINCE, assignments: { [rs[1].key]: "2" } });
    if ("error" in second) throw new Error(second.error);
    expect(second.unmatched).toEqual([]);
    expect(ids(second.continuing)).toEqual(["1", "2"]);
  });

  it("errors, with the date, when nothing falls on or after the start date", () => {
    const r = buildReview(members, [resp("Simrah Khan", "yes", "2026-09-10T00:00:00Z")], { since: SINCE });
    expect(r).toHaveProperty("error");
    expect((r as { error: string }).error).toContain("Dec 1, 2026");
  });
});
