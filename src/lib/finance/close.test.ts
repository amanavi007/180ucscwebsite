import { describe, expect, it } from "vitest";
import { closeReadiness, lockedQuarterName, parseChecklist, type QuarterClose } from "./close";

const close = (over: Partial<QuarterClose> = {}): QuarterClose => ({
  id: "c1",
  quarter_id: "q1",
  quarter_name: "Fall 2026",
  start_date: "2026-09-20",
  end_date: "2026-12-12",
  closed_at: "2026-12-20T00:00:00Z",
  closed_by: null,
  note: null,
  snapshot: {},
  reopened_at: null,
  reopened_by: null,
  reopen_reason: null,
  ...over,
});

describe("lockedQuarterName", () => {
  it("names the closed quarter a date is inside, edges included", () => {
    expect(lockedQuarterName("2026-09-20", [close()])).toBe("Fall 2026");
    expect(lockedQuarterName("2026-12-12", [close()])).toBe("Fall 2026");
  });
  it("is null outside it, or once the quarter was reopened", () => {
    expect(lockedQuarterName("2026-12-13", [close()])).toBeNull();
    expect(lockedQuarterName("2026-10-01", [close({ reopened_at: "2026-12-21T00:00:00Z" })])).toBeNull();
  });
});

describe("parseChecklist / closeReadiness", () => {
  const raw = [
    { key: "ended", label: "The quarter is over", blocking: true, ok: true, count: 0, detail: "" },
    { key: "needs_pool", label: "Every entry has a pool", blocking: true, ok: false, count: 2, detail: "2 left" },
    { key: "receipts", label: "Receipts", blocking: false, ok: false, count: 3, detail: "" },
    "junk",
    { label: "no key" },
  ];
  it("drops malformed rows", () => expect(parseChecklist(raw)).toHaveLength(3));
  it("blocks on failing blocking items only, and lists warnings separately", () => {
    const r = closeReadiness(parseChecklist(raw));
    expect(r.ready).toBe(false);
    expect(r.blockers.map((b) => b.key)).toEqual(["needs_pool"]);
    expect(r.warnings.map((b) => b.key)).toEqual(["receipts"]);
  });
  it("is ready when only warnings remain, but never on an empty list", () => {
    expect(closeReadiness(parseChecklist([raw[0], raw[2]])).ready).toBe(true);
    expect(closeReadiness([]).ready).toBe(false);
  });
});
