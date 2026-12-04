import { describe, expect, it } from "vitest";
import { parseReceiptMarkers, receiptMessage, receiptMarker } from "./receipt-marker";

const path = "0b2f6c1e-1111-4222-8333-444455556666/aaaaaaaa-1111-4222-8333-444455556666.jpg";

describe("receipt markers", () => {
  it("round-trips and hides the marker from the shown text", () => {
    const msg = receiptMessage([{ path, name: "Costco.jpg", size: 1234 }], "Sam paid");
    const parsed = parseReceiptMarkers(msg);
    expect(parsed.receipts).toEqual([{ path, name: "Costco.jpg", size: 1234 }]);
    expect(parsed.text).toBe("Log this receipt to the ledger. Sam paid");
  });
  it("strips characters that would break the marker", () => {
    expect(receiptMarker({ path, name: "a|b]c[.jpg", size: 1 })).toBe(`[receipt:${path}|abc.jpg|1]`);
  });
  it("ignores markers with a malformed path", () => {
    expect(parseReceiptMarkers("[receipt:../../etc/passwd|x|1]").receipts).toEqual([]);
  });
  it("handles several receipts", () => {
    const msg = receiptMessage([{ path, name: "a.jpg", size: 1 }, { path, name: "b.jpg", size: 2 }], "");
    expect(parseReceiptMarkers(msg).receipts).toHaveLength(2);
    expect(msg).toContain("Log these 2 receipts");
  });
  it("carries the photo date through the marker", () => {
    const msg = receiptMessage([{ path, name: "a.jpg", size: 5, takenOn: "2026-10-14" }], "");
    expect(msg).toContain(`|5|2026-10-14]`);
    expect(parseReceiptMarkers(msg).receipts[0].takenOn).toBe("2026-10-14");
  });
});
