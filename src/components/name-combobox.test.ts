import { describe, expect, it } from "vitest";
import { matchNames } from "./name-combobox";

const options = [
  { label: "Devarsh Jayakrishnan", hint: "Member" },
  { label: "Sri Haasini Saripella", hint: "Member" },
  { label: "Costco Wholesale" },
  { label: "costco wholesale" },
];

describe("matchNames", () => {
  it("lists everything (deduped, in order) when nothing is typed", () => {
    expect(matchNames(options, "").map((o) => o.label)).toEqual(["Devarsh Jayakrishnan", "Sri Haasini Saripella", "Costco Wholesale"]);
  });
  it("matches anywhere in the name, ignoring case", () => {
    expect(matchNames(options, "haas").map((o) => o.label)).toEqual(["Sri Haasini Saripella"]);
  });
  it("offers nothing once the name is typed out in full", () => {
    expect(matchNames(options, "Costco Wholesale")).toEqual([]);
  });
  it("caps the list", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ label: `Name ${i}` }));
    expect(matchNames(many, "name")).toHaveLength(8);
  });
});
