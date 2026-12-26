import { BRAND } from "../../../constants/brand";
import { colorTokens as c } from "../../../theme/tokens";
import config from "../config";
import { IEmailContent } from "./interface";
import { EMAIL_LOGO_ID } from "./logo";

interface IEmailMessage {
  subject: string;
  // The headline of the HTML; plain text has the subject for that.
  heading: string;
  // A 6-digit code, in a box of its own under its label.
  code?: { label: string; value: string };
  paragraphs: string[];
}

const FONT = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const HELP = `Questions? Write to ${BRAND.SUPPORT_EMAIL}. We'll never ask you for your password or a code.`;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const codeBox = ({ label, value }: { label: string; value: string }) =>
  [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td align="center" bgcolor="${c.primaryContainer}" style="padding:20px 12px;background:${c.primaryContainer};border-radius:8px">`,
    `<p style="margin:0;${FONT};font-size:14px;line-height:20px;color:${c.onPrimaryContainer}">${escapeHtml(label)} <strong style="display:block;margin-top:8px;font-family:Consolas,Menlo,'Courier New',monospace;font-size:34px;line-height:40px;letter-spacing:6px;color:${c.primary}">${escapeHtml(value)}</strong></p>`,
    "</td></tr></table>",
  ].join("\n");

// Plain text and HTML that say the same (D48): everything escaped, no links
// and nothing that tracks. The one image is the logo, inside the email. The
// footer line is always the last one. Tables and inline styles, because
// mail apps ignore most other CSS (design.md §17).
function write({ subject, heading, code, paragraphs }: IEmailMessage): IEmailContent {
  const title = escapeHtml(oneLine(heading));
  const small = `${FONT};font-size:13px;line-height:20px;color:${c.onSurfaceVariant}`;
  return {
    subject: oneLine(subject),
    text: [...(code ? [`${code.label} ${code.value}.`] : []), ...paragraphs, HELP, config.app.notice].join("\n\n"),
    html: [
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">',
      `<title>${title}</title></head>`,
      `<body style="margin:0;padding:0;background:${c.surfaceContainer}">`,
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.surfaceContainer}" style="background:${c.surfaceContainer}"><tr><td align="center" style="padding:32px 12px">`,
      // Outlook on Windows ignores max-width.
      '<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->',
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.surface}" style="max-width:600px;background:${c.surface};border:1px solid ${c.outlineVariant};border-radius:12px;border-collapse:separate;overflow:hidden">`,
      `<tr><td bgcolor="${c.primary}" style="padding:20px 32px;background:${c.primary};border-bottom:4px solid ${c.tertiary}">`,
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>',
      `<td style="padding-right:12px"><img src="cid:${EMAIL_LOGO_ID}" width="40" height="40" alt="" style="display:block;border:0"></td>`,
      `<td style="${FONT};font-size:21px;line-height:28px;font-weight:600;letter-spacing:-0.3px;color:${c.onPrimary}">${escapeHtml(config.app.name)}</td>`,
      "</tr></table></td></tr>",
      '<tr><td style="padding:32px 32px 16px">',
      `<h1 style="margin:0 0 20px;${FONT};font-size:24px;line-height:32px;font-weight:600;color:${c.primary};overflow-wrap:anywhere">${title}</h1>`,
      ...(code ? [codeBox(code)] : []),
      ...paragraphs.map((text) => `<p style="margin:0 0 16px;${FONT};font-size:16px;line-height:26px;color:${c.onSurface};overflow-wrap:anywhere">${escapeHtml(text)}</p>`),
      "</td></tr>",
      `<tr><td bgcolor="${c.surfaceContainer}" style="padding:20px 32px;background:${c.surfaceContainer};border-top:1px solid ${c.outlineVariant}">`,
      `<p style="margin:0 0 8px;${small}">${escapeHtml(HELP)}</p>`,
      `<p style="margin:0;${small}">${escapeHtml(config.app.notice)}</p>`,
      "</td></tr></table>",
      "<!--[if mso]></td></tr></table><![endif]-->",
      "</td></tr></table></body></html>",
    ].join("\n"),
  };
}

export const emailTemplates = {
  verificationCode: (code: string) =>
    write({
      subject: `Your ${config.app.shortName} verification code`,
      heading: "Confirm your email",
      code: { label: "Your verification code is", value: code },
      paragraphs: [
        `It expires in ${config.otp.expiresInSeconds / 60} minutes. Don't share it with anyone.`,
        "If you didn't start a membership application, you can ignore this message.",
      ],
    }),

  passwordResetCode: (code: string) =>
    write({
      subject: `Your ${config.app.shortName} password reset code`,
      heading: "Reset your password",
      code: { label: "Your password reset code is", value: code },
      paragraphs: [
        `It expires in ${config.passwordReset.expiresInSeconds / 60} minutes. Don't share it with anyone.`,
        "If you didn't ask to reset your password, you can ignore this message. Your password hasn't changed.",
      ],
    }),

  securityAlert: (title: string, body: string) => write({ subject: `${title} · ${config.app.shortName}`, heading: title, paragraphs: [body] }),

  // What the owner of an address that already has a membership gets if
  // someone tries to sign up with it. No code, nothing to act on.
  existingMembership: () =>
    write({
      subject: `About your ${config.app.shortName} membership`,
      heading: "You already have a membership",
      paragraphs: [
        "Someone started a membership application with this email address, which already has a membership.",
        "If it was you, sign in instead. If it wasn't, you don't need to do anything.",
      ],
    }),
};
