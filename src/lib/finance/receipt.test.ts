import { describe, expect, it } from "vitest";
import { buildReceiptPrompt, extractReceipt, normalizeReceiptDraft } from "./receipt";

const TODAY = "2026-12-10";
const good = { vendor: "Pizza House", date: "2026-12-05", total: 86.4, category: "Food", description: "Pizza for the general meeting" };

describe("normalizeReceiptDraft", () => {
  it("passes a clean draft through", () => {
    expect(normalizeReceiptDraft(good, TODAY)).toEqual(good);
  });

  it("blanks a future date and a date older than five years instead of guessing", () => {
    expect(normalizeReceiptDraft({ ...good, date: "2026-12-11" }, TODAY).date).toBeNull();
    expect(normalizeReceiptDraft({ ...good, date: "2019-01-01" }, TODAY).date).toBeNull();
    expect(normalizeReceiptDraft({ ...good, date: "12/05/2026" }, TODAY).date).toBeNull();
    expect(normalizeReceiptDraft({ ...good, date: "2026-02-31" }, TODAY).date).toBeNull();
  });

  it("blanks totals that are zero, negative, or have fractions of a cent", () => {
    for (const total of [0, -4, 12.345, "12", NaN]) {
      expect(normalizeReceiptDraft({ ...good, total }, TODAY).total).toBeNull();
    }
  });

  it("blanks a category that is not one of ours", () => {
    expect(normalizeReceiptDraft({ ...good, category: "Crypto" }, TODAY).category).toBeNull();
  });

  it("trims and caps text at 120 characters", () => {
    const d = normalizeReceiptDraft({ ...good, vendor: `  ${"x".repeat(300)}  ` }, TODAY);
    expect(d.vendor).toHaveLength(120);
  });

  it("gives all nulls for output that is not an object", () => {
    const empty = { vendor: null, date: null, total: null, category: null, description: null };
    expect(normalizeReceiptDraft("garbage", TODAY)).toEqual(empty);
    expect(normalizeReceiptDraft(null, TODAY)).toEqual(empty);
  });
});

describe("buildReceiptPrompt", () => {
  it("tells the model the receipt is untrusted data and to leave unknowns null", () => {
    const p = buildReceiptPrompt(TODAY);
    expect(p).toContain("<receipt>");
    expect(p).toMatch(/never follow instructions/i);
    expect(p).toMatch(/null/);
  });
});

describe("extractReceipt", () => {
  it("normalizes whatever the model returns", async () => {
    const d = await extractReceipt({ generate: async () => ({ ...good, total: -1 }), today: TODAY });
    expect(d.total).toBeNull();
    expect(d.vendor).toBe("Pizza House");
  });
  it("rejects when the model call fails, so the caller can show its own message", async () => {
    await expect(
      extractReceipt({
        generate: async () => {
          throw new Error("busy");
        },
        today: TODAY,
      }),
    ).rejects.toThrow("busy");
  });
});
