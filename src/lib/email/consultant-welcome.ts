import { escapeHtml, type EmailContent } from "./coffee-chat-confirmation";

export interface ConsultantWelcomeInput {
  firstName: string;
  chapterEmail: string;
  password: string;
  siteUrl: string;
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

/** Sent when a Junior Consultant becomes a Consultant: their login, how to sign in, and how to set up their public profile. */
export function buildConsultantWelcomeEmail(input: ConsultantWelcomeInput): EmailContent {
  const signIn = `${input.siteUrl}/login`;
  const profileUrl = `${input.siteUrl}/portal/profile`;
  const name = escapeHtml(input.firstName);
  const email = escapeHtml(input.chapterEmail);
  const password = escapeHtml(input.password);
  const subject = "Welcome to 180DC UCSC: your account is ready";

  const html = `
<div style="margin:0;padding:32px 16px;background:#e9e7df;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;">
    <tr><td style="background:${FOREST};padding:26px 40px;">
      <div style="color:${LIME};font-weight:700;letter-spacing:0.04em;font-size:15px;">180 DEGREES CONSULTING</div>
      <div style="color:#a9bfa9;font-size:13px;margin-top:2px;">UC Santa Cruz</div>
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
      <p style="margin:0 0 20px 0;"><a href="${escapeHtml(signIn)}" style="display:inline-block;background:${LIME};color:${FOREST};border:1.5px solid ${FOREST};border-radius:10px;padding:13px 26px;font-weight:700;font-size:15px;text-decoration:none;">Sign in to the portal</a></p>
      <p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:${MUTED};">Sign in with your 180DC email and the temporary password. You will be asked to choose a new password the first time.</p>

      <h2 style="margin:32px 0 8px 0;font-size:18px;color:${FOREST};">Set up your public profile</h2>
      <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;">Your profile appears on the Our Team page of our website. It takes about five minutes.</p>
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
        ${step(1, `<strong style="color:${FOREST};">Find My profile.</strong> Once you are signed in, look at the top-right corner of the portal for your <strong>name</strong> (on a phone, a circle with your <strong>initials</strong>). Click it and choose <strong>My profile</strong>. Or skip the hunt and <a href="${escapeHtml(profileUrl)}" style="color:${FOREST};font-weight:700;">open it directly</a> after signing in.`)}
        ${step(2, `<strong style="color:${FOREST};">Add a photo.</strong> A clear, well-lit headshot works best. You can crop it right on the page.`)}
        ${step(3, `<strong style="color:${FOREST};">Add your major and LinkedIn.</strong> You can also add a short bio (up to 120 characters) that shows when someone hovers over or taps your photo.`)}
        ${step(4, `<strong style="color:${FOREST};">Save to submit it.</strong> An exec reviews your profile, usually within a few days, and then it goes live on the website. Any later changes are reviewed the same way.`)}
      </table>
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
    `Sign in: ${signIn}\nYou will be asked to choose a new password the first time.`,
    "SET UP YOUR PUBLIC PROFILE\nYour profile appears on the Our Team page of our website. It takes about five minutes.",
    [
      "1. Find My profile. Once you are signed in, look at the top-right corner of the portal for your name (on a phone, a circle with your initials). Click it and choose My profile.",
      `   Direct link (after signing in): ${profileUrl}`,
      "2. Add a photo. A clear, well-lit headshot works best. You can crop it on the page.",
      "3. Add your major and LinkedIn, plus an optional short bio (up to 120 characters) that shows when someone hovers over or taps your photo.",
      "4. Save to submit it. An exec reviews your profile, usually within a few days, and then it goes live. Later changes are reviewed the same way.",
    ].join("\n"),
    "Trouble signing in or finding something? Reply to this email and we will sort it out.\nThe 180DC UCSC Exec Team",
  ].join("\n\n");

  return { subject, html, text };
}
