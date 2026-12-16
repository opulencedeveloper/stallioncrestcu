import config from "../config";
import { IEmailContent } from "./interface";

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

// Plain text and simple HTML from the same paragraphs (D48): everything
// escaped, no links, no images, nothing that tracks. The footer line is
// always the last one.
function write(subject: string, paragraphs: string[]): IEmailContent {
  const all = [...paragraphs, config.app.notice];
  return {
    subject: subject.replace(/\s+/g, " ").trim(),
    text: all.join("\n\n"),
    html: [
      '<!doctype html><html lang="en"><body style="margin:0;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1a1c1e;background:#ffffff">',
      ...all.map((paragraph) => `<p style="margin:0 0 16px">${escapeHtml(paragraph)}</p>`),
      "</body></html>",
    ].join("\n"),
  };
}

export const emailTemplates = {
  verificationCode: (code: string) =>
    write(`Your ${config.app.shortName} verification code`, [
      `Your verification code is ${code}.`,
      `It expires in ${config.otp.expiresInSeconds / 60} minutes. Don't share it with anyone.`,
      "If you didn't start a membership application, you can ignore this message.",
    ]),

  passwordResetCode: (code: string) =>
    write(`Your ${config.app.shortName} password reset code`, [
      `Your password reset code is ${code}.`,
      `It expires in ${config.passwordReset.expiresInSeconds / 60} minutes. Don't share it with anyone.`,
      "If you didn't ask to reset your password, you can ignore this message. Your password hasn't changed.",
    ]),

  securityAlert: (title: string, body: string) => write(`${title} · ${config.app.shortName}`, [body]),

  // What the owner of an address that already has a membership gets if
  // someone tries to sign up with it. No code, nothing to act on.
  existingMembership: () =>
    write(`About your ${config.app.shortName} membership`, [
      "Someone started a membership application with this email address, which already has a membership.",
      "If it was you, sign in instead. If it wasn't, you don't need to do anything.",
    ]),
};
