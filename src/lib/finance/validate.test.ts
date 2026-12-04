import { describe, expect, it } from "vitest";
import { validateEntryInput, type EntryInput } from "./validate";

const base: EntryInput = {
  type: "expense",
  date: "2026-12-05",
  amount: 20,
  pool: "unofficial",
  to_pool: null,
  fronted_by: null,
  counterparty_name: null,
  method: null,
  category: "Food",
  description: "Pizza",
};
const bad = (p: Partial<EntryInput>) => validateEntryInput({ ...base, ...p });

describe("validateEntryInput", () => {
  it("accepts a normal club-paid expense", () => {
    expect(bad({})).toEqual({ ok: true, value: base });
  });
  it("accepts a fronted expense with no pool", () => {
    expect(bad({ fronted_by: "priya", pool: null }).ok).toBe(true);
  });
  it("rejects zero, negative and sub-cent amounts", () => {
    expect(bad({ amount: 0 }).ok).toBe(false);
    expect(bad({ amount: -5 }).ok).toBe(false);
    expect(bad({ amount: 12.345 }).ok).toBe(false);
  });
  it("rejects a bad date", () => {
    expect(bad({ date: "12/05/2026" }).ok).toBe(false);
    expect(bad({ date: "2026-13-40" }).ok).toBe(false);
  });
  it("rejects a transfer with equal or missing pools", () => {
    expect(bad({ type: "transfer", pool: "unofficial", to_pool: "unofficial", description: "" }).ok).toBe(false);
    expect(bad({ type: "transfer", pool: null, to_pool: "official", description: "" }).ok).toBe(false);
    expect(bad({ type: "transfer", pool: "unofficial", to_pool: "official", description: "" }).ok).toBe(true);
  });
  it("rejects fronted_by on anything but an expense, and a pool on a fronted expense", () => {
    expect(bad({ type: "income", fronted_by: "priya" }).ok).toBe(false);
    expect(bad({ fronted_by: "priya", pool: "unofficial" }).ok).toBe(false);
  });
  it("requires a description for expenses and income", () => {
    expect(bad({ description: "  " }).ok).toBe(false);
    expect(bad({ type: "income", description: "" }).ok).toBe(false);
  });
});
