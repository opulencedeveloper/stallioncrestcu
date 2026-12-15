import config from "../config";
import EmailOutbox from "../demo-inbox/entity";
import { EmailTemplate, EmailTransport } from "../demo-inbox/enum";
import { logger } from "./logger";

interface SendInput {
  to: string;
  template: EmailTemplate;
  subject: string;
  text: string;
  inboxTokenHash: string | null;
}

// Email is log-only everywhere (Q4, safeguard SAFE-007): a message is
// written to email_outbox and a line (template and masked address, never
// the body or a code) goes to the log. Nothing is sent to a real address.
class Email {
  private async send({ to, template, subject, text, inboxTokenHash }: SendInput) {
    const now = new Date();
    await EmailOutbox.create({
      to,
      template,
      subject,
      text,
      transport: EmailTransport.Log,
      inboxTokenHash,
      createdAt: now,
      expiresAt: new Date(now.getTime() + config.email.outboxRetentionDays * 24 * 60 * 60 * 1000),
    });
    logger.info("Email written to outbox (log transport, not sent)", { template, to: logger.maskEmail(to) });
  }

  public sendVerificationCode(to: string, code: string, inboxTokenHash: string | null) {
    const minutes = config.otp.expiresInSeconds / 60;
    return this.send({
      to,
      template: EmailTemplate.VerificationCode,
      subject: `Your ${config.app.shortName} (demo) verification code`,
      text: [
        `Your verification code is ${code}.`,
        `It expires in ${minutes} minutes. Don't share it with anyone.`,
        "If you didn't start a membership application, you can ignore this message.",
        `${config.app.shortName} is a demo project. Not a real bank. No real money.`,
      ].join("\n\n"),
      inboxTokenHash,
    });
  }

  // `inboxTokenHash` is null unless the browser asking is a known device of
  // this member (D26): the code must not be readable by whoever typed the
  // address.
  public sendPasswordResetCode(to: string, code: string, inboxTokenHash: string | null) {
    const minutes = config.passwordReset.expiresInSeconds / 60;
    return this.send({
      to,
      template: EmailTemplate.PasswordResetCode,
      subject: `Your ${config.app.shortName} (demo) password reset code`,
      text: [
        `Your password reset code is ${code}.`,
        `It expires in ${minutes} minutes. Don't share it with anyone.`,
        "If you didn't ask to reset your password, you can ignore this message. Your password hasn't changed.",
        `${config.app.shortName} is a demo project. Not a real bank. No real money.`,
      ].join("\n\n"),
      inboxTokenHash,
    });
  }

  public sendSecurityAlert(to: string, title: string, body: string, inboxTokenHash: string | null) {
    return this.send({
      to,
      template: EmailTemplate.SecurityAlert,
      subject: `${title} · ${config.app.shortName} (demo)`,
      text: [body, `${config.app.shortName} is a demo project. Not a real bank. No real money.`].join("\n\n"),
      inboxTokenHash,
    });
  }

  // What the owner of an address that already has a membership would get
  // if someone tried to sign up with it. No code, nothing to act on.
  public sendExistingMembershipNotice(to: string, inboxTokenHash: string | null) {
    return this.send({
      to,
      template: EmailTemplate.ExistingMembership,
      subject: `About your ${config.app.shortName} (demo) membership`,
      text: [
        "Someone started a membership application with this email address, which already has a membership.",
        "If it was you, sign in instead. If it wasn't, you don't need to do anything.",
        `${config.app.shortName} is a demo project. Not a real bank. No real money.`,
      ].join("\n\n"),
      inboxTokenHash,
    });
  }
}

export const email = new Email();
