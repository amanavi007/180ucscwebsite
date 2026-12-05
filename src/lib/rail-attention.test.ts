import { describe, expect, it } from "vitest";
import { buildAttentionItems } from "./admin-attention";
import { railAttentionFromItems } from "./rail-attention";

const base = { quarterId: null, lowAttendance: null, draftUnfinalized: null, pendingTeamSubmissions: null };

describe("railAttentionFromItems", () => {
  it("puts a dot on a place with something late, and a sentence for when the rail is open", () => {
    const r = railAttentionFromItems(buildAttentionItems({ ...base, outreachReplies: 3, financeOwedOld: 2 }));
    expect(r["admin-outreach"]).toEqual({ dot: true, text: "3 outreach replies are waiting for an exec" });
    expect(r["admin-finance"]?.dot).toBe(true);
  });
  it("keeps non-urgent things to the sentence, with no dot", () => {
    const r = railAttentionFromItems(buildAttentionItems({ ...base, financeUnpaid: 5 }));
    expect(r["admin-finance"]).toMatchObject({ dot: false });
    expect(r["admin-finance"]?.text).toMatch(/unpaid/);
  });
  it("says nothing about places with nothing waiting", () => {
    expect(railAttentionFromItems([])).toEqual({});
  });
});
