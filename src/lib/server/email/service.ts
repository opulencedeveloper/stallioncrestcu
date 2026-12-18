import mongoose from "mongoose";
import config from "../config";
import { connectDB } from "../utils/db";
import { logger } from "../utils/logger";
import EmailOutbox, { EmailDay } from "./entity";
import { EmailFailure, EmailResult, EmailTemplate, EmailTransport } from "./enum";
import { EmailSendResult, IEmailContent } from "./interface";
import { resend } from "./resend";
import { emailSettingsProblem } from "./settings";
import { emailTemplates } from "./template";

const DUPLICATE_KEY = 11000;
// Resend counts its daily quota by the UTC day, so the limit does too.
const utcDay = (moment: Date) => moment.toISOString().slice(0, 10);

// Every email goes through here (architecture.md §5.8, D48). The database
// decides first: in the test and walkthrough databases nothing is ever sent
// or printed. Then EMAIL_TRANSPORT. Each method says whether the email went
// out and never throws because it didn't.
class EmailService {
  public sendVerificationCode(to: string, code: string) {
    return this.send(to, EmailTemplate.VerificationCode, emailTemplates.verificationCode(code));
  }

  public sendPasswordResetCode(to: string, code: string) {
    return this.send(to, EmailTemplate.PasswordResetCode, emailTemplates.passwordResetCode(code));
  }

  // `idempotencyKey`: the same on every try of one alert, so Resend sends it
  // once whoever tries (task 1b). Without one, each call is its own email.
  public sendSecurityAlert(to: string, title: string, body: string, idempotencyKey?: string) {
    return this.send(to, EmailTemplate.SecurityAlert, emailTemplates.securityAlert(title, body), idempotencyKey);
  }

  public sendExistingMembershipNotice(to: string) {
    return this.send(to, EmailTemplate.ExistingMembership, emailTemplates.existingMembership());
  }

  private async send(to: string, template: EmailTemplate, content: IEmailContent, idempotencyKey?: string): Promise<boolean> {
    await connectDB();
    const isPractice = config.db.isPractice;
    const transport = isPractice ? EmailTransport.Practice : (config.email.transport ?? EmailTransport.Terminal);
    const now = new Date();
    const record = await EmailOutbox.create({
      template,
      to: logger.maskEmail(to),
      transport,
      result: EmailResult.NotSent,
      reason: EmailFailure.Unfinished,
      createdAt: now,
      expiresAt: new Date(now.getTime() + config.email.outboxRetentionDays * 24 * 60 * 60 * 1000),
      ...(isPractice && { recipient: to, ...content }),
    });

    const outcome = await this.deliver(transport, to, content, idempotencyKey ?? record.id);
    const done = { [EmailTransport.Practice]: EmailResult.Kept, [EmailTransport.Terminal]: EmailResult.Printed, [EmailTransport.Resend]: EmailResult.Sent };
    await EmailOutbox.updateOne(
      { _id: record._id },
      { $set: outcome.sent ? { result: done[transport], reason: null } : { result: EmailResult.NotSent, reason: outcome.reason } },
    );
    const about = { template, transport, to: logger.maskEmail(to) };
    if (outcome.sent) logger.info("Email done", about);
    else logger.warn("Email not sent", { ...about, reason: outcome.reason });
    return outcome.sent;
  }

  private async deliver(transport: EmailTransport, to: string, content: IEmailContent, idempotencyKey: string): Promise<EmailSendResult> {
    if (transport === EmailTransport.Practice) return this.keep();
    if (emailSettingsProblem()) return { sent: false, reason: EmailFailure.Settings };
    if (transport === EmailTransport.Terminal) return this.print(to, content);
    if (this.isReserved(to)) return { sent: false, reason: EmailFailure.ReservedAddress };
    if (!(await this.countToday())) return { sent: false, reason: EmailFailure.DailyLimit };
    return resend.send(to, content, idempotencyKey);
  }

  // The walkthrough makes the next email fail by leaving a record here with
  // its own script (scripts/walkthrough-email-fault.ts). Looked for only in
  // the practice databases, and there is no collection for it elsewhere.
  private async keep(): Promise<EmailSendResult> {
    const fault = await mongoose.connection.db!.collection(config.email.practiceFaults).findOneAndDelete({});
    return fault ? { sent: false, reason: EmailFailure.Simulated } : { sent: true };
  }

  // On purpose not through the logger, which never gets a code. Control
  // characters go, so no text can play tricks with the terminal.
  private print(to: string, { subject, text }: IEmailContent): EmailSendResult {
    const line = "=".repeat(72);
    const email = [`To:      ${to}`, `Subject: ${subject}`, "", text].join("\n").replace(/[^\P{C}\n]/gu, "");
    console.log(`\n${line}\nEMAIL (printed here only, nothing was sent)\n${line}\n${email}\n${line}\n`);
    return { sent: true };
  }

  // Reserved for examples and tests (RFC 2606, RFC 6761): nobody has them.
  public isReserved(address: string) {
    const domain = address.slice(address.lastIndexOf("@") + 1).toLowerCase().replace(/\.$/, "");
    return /(^|\.)(example\.(com|net|org)|test|example|invalid|localhost)$/.test(domain);
  }

  // Takes one of the day's emails, counted in one atomic step. At the limit
  // the upsert meets the day's own record and the unique index refuses it.
  private async countToday(): Promise<boolean> {
    try {
      await EmailDay.updateOne(
        { date: utcDay(new Date()), count: mongoose.trusted({ $lt: config.email.perDay }) },
        { $inc: { count: 1 } },
        { upsert: true },
      );
      return true;
    } catch (error) {
      if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
      // Two first emails of a day at once also end here: one more look.
      const result = await EmailDay.updateOne(
        { date: utcDay(new Date()), count: mongoose.trusted({ $lt: config.email.perDay }) },
        { $inc: { count: 1 } },
      );
      return result.modifiedCount === 1;
    }
  }
}

export const emailService = new EmailService();
