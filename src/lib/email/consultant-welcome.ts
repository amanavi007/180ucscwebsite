import { escapeHtml, type EmailContent } from "./coffee-chat-confirmation";

/** The chapter Slack invite. Update it here if the link is ever regenerated. */
export const SLACK_INVITE_URL =
  "https://join.slack.com/t/slug180/shared_invite/zt-4js7ph3sw-exQMZYsLMPVwas4ljP5Vlg";

/** The continued interest form new Consultants fill out. Execs can override it in Admin > Settings. */
export const DEFAULT_INTEREST_FORM_URL = "https://forms.gle/Bv7p1N6b1P2WfrKL8";

/** Where the Drive to-do points until an exec sets the chapter's shared Drive link in Admin > Settings. */
export const DEFAULT_DRIVE_URL = "https://drive.google.com/drive/shared-drives";

export interface ConsultantWelcomeInput {
  firstName: string;
  chapterEmail: string;
  password: string;
  siteUrl: string;
  /** The quarter they start as a Consultant, e.g. "Winter 2027". Unknown means "next quarter". */
  startQuarter?: string | null;
  /** Overrides the default Slack invite link. */
  slackUrl?: string;
  /** Overrides the default continued interest form link. */
  interestFormUrl?: string;
  /** Overrides the default shared Drive link. */
  driveUrl?: string;
}

/**
 * The quarter after a "Season YYYY" name. Quarters run Fall, Winter, Spring (the chapter skips
 * Summer), so Fall 2026 is followed by Winter 2027 and Spring 2027 by Fall 2027. Null if the name
 * isn't in that form.
 */
export function quarterAfter(name: string | null | undefined): string | null {
  const m = name?.trim().match(/^(fall|winter|spring|summer)\s+(\d{4})$/i);
  if (!m) return null;
  const year = Number(m[2]);
  switch (m[1].toLowerCase()) {
    case "fall":
      return `Winter ${year + 1}`;
    case "winter":
      return `Spring ${year}`;
    default:
      return `Fall ${year}`;
  }
}

const FOREST = "#14301a";
const LIME = "#c8f169";
const MUTED = "#6b7a6c";
const BODY = "#2c4430";

function step(n: number, html: string): string {
  return `<tr>
    <td valign="top" style="width:40px;padding:0 0 16px 0;">
      <div style="width:26px;height:26px;border-radius:13px;background:${FOREST};color:${LIME};font-weight:700;font-size:13px;line-height:26px;text-align:center;">${n}</div>
    </td>
    <td valign="top" style="padding:3px 0 16px 0;font-size:15px;line-height:1.6;color:${BODY};">${html}</td>
  </tr>`;
}

function todo(title: string, content: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px 0;border:1px solid #e3dfd0;border-radius:12px;">
    <tr><td style="padding:18px 20px;">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
        <td width="34" valign="top"><div style="width:20px;height:20px;border:2px solid ${FOREST};border-radius:5px;"></div></td>
        <td valign="top"><div style="font-size:17px;font-weight:700;line-height:1.3;color:${FOREST};margin:0 0 8px 0;">${title}</div>${content}</td>
      </tr></table>
    </td></tr>
  </table>`;
}

/** A plain lime button. */
function button(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${LIME};color:${FOREST};border:1.5px solid ${FOREST};border-radius:10px;padding:12px 24px;font-weight:700;font-size:15px;text-decoration:none;">${label}</a>`;
}

/** A to-do body with an app logo on the left, then a button. */
function withLogo(logoUrl: string, alt: string, paragraph: string, cta: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td width="56" valign="top"><img src="${escapeHtml(logoUrl)}" alt="${alt}" width="40" height="40" style="display:block;width:40px;height:40px;border:0;" /></td>
    <td valign="top"><p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">${paragraph}</p></td>
  </tr></table>
  ${cta}`;
}

/**
 * Sent when a Junior Consultant becomes a Consultant: the offer, why they were picked, their login,
 * and a to-do list (interest form, portal, Slack, shared Drive, public profile).
 */
export function buildConsultantWelcomeEmail(input: ConsultantWelcomeInput): EmailContent {
  const signIn = `${input.siteUrl}/login`;
  const slackUrl = input.slackUrl || SLACK_INVITE_URL;
  const formUrl = input.interestFormUrl || DEFAULT_INTEREST_FORM_URL;
  const driveUrl = input.driveUrl || DEFAULT_DRIVE_URL;
  const slackLogoUrl = `${input.siteUrl}/email-slack.png`;
  const driveLogoUrl = `${input.siteUrl}/email-drive.png`;
  const logoUrl = `${input.siteUrl}/email-logo-white.png`;
  const profileUrl = `${input.siteUrl}/portal/profile`;
  const name = escapeHtml(input.firstName);
  const email = escapeHtml(input.chapterEmail);
  const password = escapeHtml(input.password);
  const startText = input.startQuarter ? `beginning in ${input.startQuarter}` : "beginning next quarter";
  const start = escapeHtml(startText);
  const startShort = input.startQuarter ? `in ${input.startQuarter}` : "next quarter";
  const subject = "Your offer to join 180DC UCSC as a Consultant";

  const offer = `We are excited to formally offer you the opportunity to join 180 Degrees Consulting at UCSC as a Consultant ${startText}.`;
  const why =
    "Your commitment, participation and quality of work throughout the Junior Consultant program stood out this quarter. We based our decisions on attendance, engagement, contributions during activities like prelim research, overall work quality and enthusiasm for consulting. We are confident you will be a strong contributor to our team and to the local nonprofit clients we serve.";
  const formText =
    "Confirm that you can commit to 180DC this coming quarter and beyond. As a Consultant you will be on a project team working directly with real nonprofit clients, so professionalism, communication and punctuality matter.";
  const loginText =
    "This password works for both your 180DC Google account (Gmail and Drive) and the portal. The portal asks you to choose a new one the first time you sign in; your Google password stays the same until you change it.";
  const slackText =
    "Key updates and announcements are shared on Slack from now on. Join with your 180DC email, download the app and check it regularly so you never miss one.";
  const driveText = `Sign in with your 180DC account and look through past deliverables, prelim research and project materials. It is the best way to stay sharp and be ready to start ${escapeHtml(startShort)}.`;
  const closing = `Thank you again for all of your effort this quarter. We are excited to have you continue with 180 Degrees Consulting and look forward to the impact you will make as a Consultant.`;

  const html = `
<div style="margin:0;padding:32px 16px;background:#e9e7df;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;">
    <tr><td style="background:${FOREST};padding:28px 40px;border-bottom:4px solid ${LIME};">
      <img src="${escapeHtml(logoUrl)}" alt="180 Degrees Consulting UC Santa Cruz" width="240" style="display:block;width:240px;max-width:100%;height:auto;border:0;" />
    </td></tr>
    <tr><td style="padding:36px 40px 12px 40px;color:${BODY};">
      <h1 style="margin:0 0 12px 0;font-size:26px;line-height:1.25;color:${FOREST};">Congratulations, ${name}!</h1>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;">We are excited to formally offer you the opportunity to join 180 Degrees Consulting at UCSC as a Consultant <strong style="color:${FOREST};">${start}</strong>.</p>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;">${why}</p>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;">It was a pleasure working with you this quarter, and we are proud of the effort and growth you showed throughout the program.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5ee;border:1px solid #e3dfd0;border-radius:12px;margin:20px 0;">
        <tr><td style="padding:14px 20px 4px 20px;font-size:13px;color:${MUTED};">Your 180DC email</td></tr>
        <tr><td style="padding:0 20px 12px 20px;font-family:Menlo,Consolas,monospace;font-size:15px;font-weight:700;color:${FOREST};">${email}</td></tr>
        <tr><td style="padding:0 20px 4px 20px;font-size:13px;color:${MUTED};">Temporary password</td></tr>
        <tr><td style="padding:0 20px 12px 20px;font-family:Menlo,Consolas,monospace;font-size:15px;font-weight:700;color:${FOREST};">${password}</td></tr>
        <tr><td style="padding:0 20px 16px 20px;font-size:13px;line-height:1.5;color:${MUTED};">${loginText}</td></tr>
      </table>
      <h2 style="margin:28px 0 6px 0;font-size:20px;color:${FOREST};">Your next steps</h2>
      <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Start with the interest form, then work through the rest to get fully set up.</p>

      ${todo(
        `Fill out the continued interest form <span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:${LIME};color:${FOREST};font-size:12px;font-weight:700;vertical-align:middle;">Required</span>`,
        `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">${formText}</p>
        ${button(formUrl, "Fill out the form")}`,
      )}

      ${todo(
        "Sign in to the portal",
        `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Use your 180DC email and the temporary password above.</p>
        ${button(signIn, "Sign in to the portal")}`,
      )}

      ${todo("Join our Slack", withLogo(slackLogoUrl, "Slack", slackText, button(slackUrl, "Join Slack")))}

      ${todo("Explore the shared Drive", withLogo(driveLogoUrl, "Google Drive", driveText, button(driveUrl, "Open the shared Drive")))}

      ${todo(
        "Set up your public profile",
        `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Your profile appears on the Our Team page of our website. It takes about five minutes.</p>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
          ${step(1, `<strong style="color:${FOREST};">Find My profile.</strong> Once you are signed in, look at the top-right corner of the portal for your <strong>name</strong> (on a phone, a circle with your <strong>initials</strong>). Click it and choose <strong>My profile</strong>. Or skip the hunt and <a href="${escapeHtml(profileUrl)}" style="color:${FOREST};font-weight:700;">open it directly</a> after signing in.`)}
          ${step(2, `<strong style="color:${FOREST};">Add a photo.</strong> A clear, well-lit headshot works best. You can crop it right on the page.`)}
          ${step(3, `<strong style="color:${FOREST};">Add your major and LinkedIn.</strong> You can also add a short bio (up to 120 characters) that shows when someone hovers over or taps your photo.`)}
          ${step(4, `<strong style="color:${FOREST};">Save to submit it.</strong> An exec reviews your profile, usually within a few days, and then it goes live on the website. Any later changes are reviewed the same way.`)}
        </table>`,
      )}

      <p style="margin:8px 0 16px 0;font-size:15px;line-height:1.6;">${closing}</p>
    </td></tr>
    <tr><td style="padding:8px 40px 32px 40px;">
      <div style="border-top:1px solid #eee9da;padding-top:18px;font-size:13px;line-height:1.6;color:${MUTED};">Questions, or trouble signing in? Reply to this email and we will sort it out.</div>
      <div style="padding-top:12px;font-size:15px;line-height:1.6;color:${BODY};">Sincerely,<br /><strong style="color:${FOREST};">The 180DC UCSC Exec Team</strong></div>
    </td></tr>
  </table>
</div>`.trim();

  const text = [
    `Congratulations, ${input.firstName}!`,
    offer,
    why,
    "It was a pleasure working with you this quarter, and we are proud of the effort and growth you showed throughout the program.",
    `Your 180DC email: ${input.chapterEmail}\nTemporary password: ${input.password}\n${loginText}`,
    "YOUR NEXT STEPS\nStart with the interest form, then work through the rest to get fully set up.",
    `[ ] 1. Fill out the continued interest form (required): ${formUrl}\n    ${formText}`,
    `[ ] 2. Sign in to the portal: ${signIn}\n    Use your 180DC email and the temporary password above.`,
    `[ ] 3. Join our Slack: ${slackUrl}\n    ${slackText}`,
    `[ ] 4. Explore the shared Drive: ${driveUrl}\n    Sign in with your 180DC account and look through past deliverables, prelim research and project materials. It is the best way to stay sharp and be ready to start ${startShort}.`,
    [
      "[ ] 5. Set up your public profile (about five minutes). It appears on the Our Team page of our website.",
      "    a. Find My profile. Once you are signed in, look at the top-right corner of the portal for your name (on a phone, a circle with your initials). Click it and choose My profile.",
      `       Direct link (after signing in): ${profileUrl}`,
      "    b. Add a photo. A clear, well-lit headshot works best. You can crop it on the page.",
      "    c. Add your major and LinkedIn, plus an optional short bio (up to 120 characters) that shows when someone hovers over or taps your photo.",
      "    d. Save to submit it. An exec reviews your profile, usually within a few days, and then it goes live. Later changes are reviewed the same way.",
    ].join("\n"),
    closing,
    "Questions, or trouble signing in? Reply to this email and we will sort it out.",
    "Sincerely,\nThe 180DC UCSC Exec Team",
  ].join("\n\n");

  return { subject, html, text };
}
