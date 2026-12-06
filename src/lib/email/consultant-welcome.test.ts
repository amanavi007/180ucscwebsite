import { describe, expect, it } from "vitest";
import { buildConsultantWelcomeEmail, quarterAfter, DEFAULT_INTEREST_FORM_URL, DEFAULT_DRIVE_URL } from "./consultant-welcome";

const base = { firstName: "Maya", chapterEmail: "maya.chen@180dc.org", password: "pw$1", siteUrl: "https://x.org" };

describe("buildConsultantWelcomeEmail", () => {
  it("includes login details, sign-in and profile links, and where My profile lives", () => {
    const e = buildConsultantWelcomeEmail(base);
    for (const part of ["maya.chen@180dc.org", "pw$1", "https://x.org/login", "https://x.org/portal/profile", "top-right"]) {
      expect(e.html).toContain(part);
      expect(e.text).toContain(part);
    }
  });
  it("links the Slack invite, with a logo, and the override wins", () => {
    const e = buildConsultantWelcomeEmail(base);
    expect(e.html).toContain("https://join.slack.com/t/slug180/");
    expect(e.html).toContain("https://x.org/email-slack.png");
    expect(e.text).toContain("https://join.slack.com/t/slug180/");
    expect(buildConsultantWelcomeEmail({ ...base, slackUrl: "https://join.slack.com/t/other/x" }).html).toContain("t/other/x");
  });
  it("uses the logo banner in the header", () => {
    expect(buildConsultantWelcomeEmail(base).html).toContain("https://x.org/email-logo-white.png");
  });
  it("escapes names and passwords in the html", () => {
    const e = buildConsultantWelcomeEmail({ ...base, firstName: "<b>x</b>", password: "a<b" });
    expect(e.html).not.toContain("<b>x</b>");
    expect(e.html).toContain("a&lt;b");
  });
  it("states the offer with the start quarter, or next quarter when unknown", () => {
    const e = buildConsultantWelcomeEmail({ ...base, startQuarter: "Winter 2027" });
    expect(e.subject).toContain("offer");
    expect(e.html).toContain("beginning in Winter 2027");
    expect(e.text).toContain("beginning in Winter 2027");
    expect(buildConsultantWelcomeEmail(base).text).toContain("beginning next quarter");
  });
  it("links the interest form and shared Drive with defaults, and overrides win", () => {
    const e = buildConsultantWelcomeEmail(base);
    for (const part of [DEFAULT_INTEREST_FORM_URL, DEFAULT_DRIVE_URL]) {
      expect(e.html).toContain(part);
      expect(e.text).toContain(part);
    }
    expect(e.html).toContain("https://x.org/email-drive.png");
    const custom = buildConsultantWelcomeEmail({ ...base, interestFormUrl: "https://forms.gle/new", driveUrl: "https://drive.google.com/drive/folders/abc" });
    expect(custom.html).toContain("https://forms.gle/new");
    expect(custom.text).toContain("https://drive.google.com/drive/folders/abc");
  });
  it("puts the interest form first and signs as the exec team", () => {
    const e = buildConsultantWelcomeEmail(base);
    expect(e.text.indexOf("interest form")).toBeLessThan(e.text.indexOf("Sign in to the portal"));
    expect(e.text).toContain("The 180DC UCSC Exec Team");
  });
});

describe("quarterAfter", () => {
  it("goes Fall to Winter (next year), Winter to Spring, Spring to Fall", () => {
    expect(quarterAfter("Fall 2026")).toBe("Winter 2027");
    expect(quarterAfter("Winter 2027")).toBe("Spring 2027");
    expect(quarterAfter("spring 2027")).toBe("Fall 2027");
    expect(quarterAfter("Summer 2027")).toBe("Fall 2027");
  });
  it("is null for names it can't read", () => {
    expect(quarterAfter("Q1 onboarding")).toBeNull();
    expect(quarterAfter(null)).toBeNull();
  });
});
