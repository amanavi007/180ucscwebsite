import { describe, expect, it } from "vitest";
import { buildConsultantWelcomeEmail } from "./consultant-welcome";

const base = { firstName: "Maya", chapterEmail: "maya.chen@180dc.org", password: "pw$1", siteUrl: "https://x.org" };

describe("buildConsultantWelcomeEmail", () => {
  it("includes login details, sign-in and profile links, and where My profile lives", () => {
    const e = buildConsultantWelcomeEmail(base);
    for (const part of ["maya.chen@180dc.org", "pw$1", "https://x.org/login", "https://x.org/portal/profile", "top-right"]) {
      expect(e.html).toContain(part);
      expect(e.text).toContain(part);
    }
  });
  it("escapes names and passwords in the html", () => {
    const e = buildConsultantWelcomeEmail({ ...base, firstName: "<b>x</b>", password: "a<b" });
    expect(e.html).not.toContain("<b>x</b>");
    expect(e.html).toContain("a&lt;b");
  });
});
