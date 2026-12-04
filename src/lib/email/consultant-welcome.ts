import { escapeHtml, type EmailContent } from "./coffee-chat-confirmation";

/** The chapter Slack invite. Update it here if the link is ever regenerated. */
export const SLACK_INVITE_URL =
  "https://join.slack.com/t/slug180/shared_invite/zt-4js7ph3sw-exQMZYsLMPVwas4ljP5Vlg";

export interface ConsultantWelcomeInput {
  firstName: string;
  chapterEmail: string;
  password: string;
  siteUrl: string;
  /** Overrides the default Slack invite link. */
  slackUrl?: string;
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

/** Sent when a Junior Consultant becomes a Consultant: their login, how to sign in, and how to set up their public profile. */
export function buildConsultantWelcomeEmail(input: ConsultantWelcomeInput): EmailContent {
  const signIn = `${input.siteUrl}/login`;
  const slackUrl = input.slackUrl || SLACK_INVITE_URL;
  const slackLogoUrl = `${input.siteUrl}/email-slack.png`;
  const logoUrl = `${input.siteUrl}/email-logo-white.png`;
  const profileUrl = `${input.siteUrl}/portal/profile`;
  const name = escapeHtml(input.firstName);
  const email = escapeHtml(input.chapterEmail);
  const password = escapeHtml(input.password);
  const subject = "Welcome to 180DC UCSC: your account is ready";

  const html = `
<div style="margin:0;padding:32px 16px;background:#e9e7df;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;">
    <tr><td style="background:${FOREST};padding:28px 40px;border-bottom:4px solid ${LIME};">
      <img src="${escapeHtml(logoUrl)}" alt="180 Degrees Consulting UC Santa Cruz" width="240" style="display:block;width:240px;max-width:100%;height:auto;border:0;" />
    </td></tr>
    <tr><td style="padding:36px 40px 12px 40px;color:${BODY};">
      <h1 style="margin:0 0 12px 0;font-size:26px;line-height:1.25;color:${FOREST};">Welcome to the team, ${name}.</h1>
      <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;">Congratulations on completing the Junior Consultant program. You are now a Consultant, and your 180DC account and portal access are ready.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5ee;border:1px solid #e3dfd0;border-radius:12px;margin:20px 0;">
        <tr><td style="padding:14px 20px 4px 20px;font-size:13px;color:${MUTED};">Your 180DC email</td></tr>
        <tr><td style="padding:0 20px 12px 20px;font-family:Menlo,Consolas,monospace;font-size:15px;font-weight:700;color:${FOREST};">${email}</td></tr>
        <tr><td style="padding:0 20px 4px 20px;font-size:13px;color:${MUTED};">Temporary password</td></tr>
        <tr><td style="padding:0 20px 16px 20px;font-family:Menlo,Consolas,monospace;font-size:15px;font-weight:700;color:${FOREST};">${password}</td></tr>
      </table>
      <h2 style="margin:28px 0 6px 0;font-size:20px;color:${FOREST};">Your to-do list</h2>
      <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Three things to finish so you are fully set up.</p>

      ${todo(
        "Sign in to the portal",
        `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Use your 180DC email and the temporary password above. You will choose a new password the first time.</p>
        <a href="${escapeHtml(signIn)}" style="display:inline-block;background:${LIME};color:${FOREST};border:1.5px solid ${FOREST};border-radius:10px;padding:12px 24px;font-weight:700;font-size:15px;text-decoration:none;">Sign in to the portal</a>`,
      )}

      ${todo(
        "Join our Slack",
        `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td width="56" valign="top"><img src="${escapeHtml(slackLogoUrl)}" alt="Slack" width="40" height="40" style="display:block;width:40px;height:40px;border:0;" /></td>
          <td valign="top"><p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">Slack is where the chapter talks: announcements, your project team and quick questions. Join with your 180DC email so everyone can find you.</p></td>
        </tr></table>
        <a href="${escapeHtml(slackUrl)}" style="display:inline-block;background:${LIME};color:${FOREST};border:1.5px solid ${FOREST};border-radius:10px;padding:12px 24px;font-weight:700;font-size:15px;text-decoration:none;">Join Slack</a>`,
      )}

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
    </td></tr>
    <tr><td style="padding:8px 40px 32px 40px;">
      <div style="border-top:1px solid #eee9da;padding-top:18px;font-size:13px;line-height:1.6;color:${MUTED};">Trouble signing in or finding something? Reply to this email and we will sort it out.<br />The 180DC UCSC Exec Team</div>
    </td></tr>
  </table>
</div>`.trim();

  const text = [
    `Welcome to the team, ${input.firstName}.`,
    "Congratulations on completing the Junior Consultant program. You are now a Consultant, and your 180DC account and portal access are ready.",
    `Your 180DC email: ${input.chapterEmail}\nTemporary password: ${input.password}`,
    "YOUR TO-DO LIST\nThree things to finish so you are fully set up.",
    `[ ] 1. Sign in to the portal: ${signIn}\n    Use your 180DC email and the temporary password above. You will choose a new password the first time.`,
    `[ ] 2. Join our Slack: ${slackUrl}\n    Slack is where the chapter talks: announcements, your project team and quick questions. Join with your 180DC email so everyone can find you.`,
    [
      "[ ] 3. Set up your public profile (about five minutes). It appears on the Our Team page of our website.",
      "    a. Find My profile. Once you are signed in, look at the top-right corner of the portal for your name (on a phone, a circle with your initials). Click it and choose My profile.",
      `       Direct link (after signing in): ${profileUrl}`,
      "    b. Add a photo. A clear, well-lit headshot works best. You can crop it on the page.",
      "    c. Add your major and LinkedIn, plus an optional short bio (up to 120 characters) that shows when someone hovers over or taps your photo.",
      "    d. Save to submit it. An exec reviews your profile, usually within a few days, and then it goes live. Later changes are reviewed the same way.",
    ].join("\n"),
    "Trouble signing in or finding something? Reply to this email and we will sort it out.\nThe 180DC UCSC Exec Team",
  ].join("\n\n");

  return { subject, html, text };
}
