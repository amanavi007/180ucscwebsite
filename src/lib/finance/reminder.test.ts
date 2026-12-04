import { describe, expect, it } from "vitest";
import { buildGroupReminder, buildPersonReminder } from "./reminder";

describe("reminders", () => {
  it("lists who still owes, sorted, and says where to pay", () => {
    const text = buildGroupReminder({ collection: "Winter dues", amountCents: 2500, names: ["Zoe Lin", "Amy Park"], holderName: "Aanya" });
    expect(text).toContain("Winter dues ($25.00 each)");
    expect(text).toContain("2 people");
    expect(text).toContain("Amy Park, Zoe Lin.");
    expect(text).toContain("to Aanya");
  });
  it("handles nobody left and a missing holder", () => {
    expect(buildGroupReminder({ collection: "Dues", amountCents: 100, names: [], holderName: null })).toContain("settled");
    expect(buildGroupReminder({ collection: "Dues", amountCents: 100, names: ["A"], holderName: null })).not.toContain(" to ");
  });
  it("addresses one person by first name", () => {
    expect(buildPersonReminder({ collection: "Jackets", amountCents: 4000, name: "Priya Shah", holderName: "Aanya" })).toMatch(/^Hi Priya! .*\$40\.00.*to Aanya/);
  });
});
