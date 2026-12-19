import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import config from "@/lib/server/config";
import EmailOutbox from "@/lib/server/email/entity";
import { EmailResult } from "@/lib/server/email/enum";
import { JobTrigger } from "@/lib/server/job/enum";
import { jobService } from "@/lib/server/job/service";
import { ledgerService } from "@/lib/server/ledger/service";
import { memberService } from "@/lib/server/member/service";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind, NotificationLinkType } from "@/lib/server/notification/enum";
import { notificationService } from "@/lib/server/notification/service";
import { goTo, link, NO_ACCOUNT, OUT, plainMonday, runThrough, submit } from "../../support/external";
import { createVerifiedMember, emailsTo } from "../../support/members";
import { CookieJar } from "../../support/http";
import { createPayer } from "../../support/transfers";

// Emails about money that didn't move as planned (Phase 4B, task 1b): one
// that couldn't be sent is tried again by the next job run, at most 3 tries
// in all, and never again once one went out. Resend's Idempotency-Key is
// the alert's, the same on every try, so two runs can't send it twice.
const emailRun = () => jobService.run([], JobTrigger.Script);
const faults = () => mongoose.connection.db!.collection(config.email.practiceFaults);
const returnedMails = async (email: string) => (await emailsTo(email)).filter(({ subject }) => subject?.includes("returned"));

describe("emails about a returned transfer, in the test database", () => {
  it("fails twice, then goes out on the third run, and is never sent again", async () => {
    const who = await createPayer("Jordan", "Sample", { checking: 1_000_00 });
    const monday = plainMonday();
    await goTo(monday);
    const { reference } = (await submit(who, OUT, (await link(who, NO_ACCOUNT)).linked.id, 50_00)).transfer;
    await faults().insertMany([{}, {}]);
    await runThrough(reference, "returned");
    expect((await returnedMails(who.email)).map(({ result }) => result)).toEqual(["not_sent"]);
    await emailRun();
    expect((await returnedMails(who.email)).map(({ result }) => result)).toEqual(["not_sent", "not_sent"]);
    await emailRun();
    await emailRun();
    await emailRun();
    expect((await returnedMails(who.email)).map(({ result }) => result)).toEqual(["not_sent", "not_sent", "kept"]);
    expect(await faults().countDocuments()).toBe(0);
  });

  it("gives up after 3 tries; the alert stays on the Security page", async () => {
    const who = await createPayer("Jordan", "Sample", { checking: 1_000_00 });
    await goTo(plainMonday());
    const { reference } = (await submit(who, OUT, (await link(who, NO_ACCOUNT)).linked.id, 50_00)).transfer;
    await faults().insertMany([{}, {}, {}, {}]);
    await runThrough(reference, "returned");
    for (let run = 0; run < 4; run++) await emailRun();
    expect((await returnedMails(who.email)).map(({ result }) => result)).toEqual(["not_sent", "not_sent", "not_sent"]);
    expect(await faults().countDocuments()).toBe(1);
    expect(await Notification.countDocuments({ kind: NotificationKind.TransferReturned })).toBe(1);
  });
});

describe("emails about money through Resend", () => {
  const TO = "jordan.reader@mail-provider.net";
  const keys: string[] = [];
  let answers: (() => Promise<Response>)[];
  let alertId: string;

  const answer = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });
  const refused = answer(422, { name: "validation_error" });
  const ok = answer(200, { id: "5e3c7c1b-0000-4000-8000-000000000000" });

  beforeEach(async () => {
    keys.length = 0;
    await createVerifiedMember(new CookieJar(), { email: TO });
    const member = (await memberService.findByEmail(TO))!;
    await ledgerService.transaction((session) =>
      notificationService.alertAboutTransfer(member.id, NotificationKind.TransferReturned, { title: "Transfer to another bank was returned", body: "Your transfer was returned." }, { type: NotificationLinkType.Transfer, id: "ABC123" }, session),
    );
    alertId = String((await Notification.findOne({ kind: NotificationKind.TransferReturned }).lean())!._id);
    vi.spyOn(config.db, "isPractice", "get").mockReturnValue(false);
    for (const [name, value] of Object.entries({ EMAIL_TRANSPORT: "resend", MAIL_FROM: "Stallion Crest <hello@mail.stallion-crest.net>", RESEND_API_KEY: "re_fake-key-for-tests" })) vi.stubEnv(name, value);
    for (const method of ["info", "warn"] as const) vi.spyOn(console, method).mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit & { headers: Record<string, string> }) => {
      keys.push(init.headers["Idempotency-Key"]);
      return (answers.length > 1 ? answers.shift()! : answers[0])();
    }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("every try carries the alert's own key; after it went out, no run sends it again", async () => {
    answers = [refused, refused, ok];
    for (let run = 0; run < 5; run++) await emailRun();
    expect(keys).toEqual([`alert:${alertId}`, `alert:${alertId}`, `alert:${alertId}`]);
    expect(await EmailOutbox.countDocuments({ result: EmailResult.Sent })).toBe(1);
  });

  it("at most 3 tries in all", async () => {
    answers = [refused];
    for (let run = 0; run < 6; run++) await emailRun();
    expect(keys).toHaveLength(3);
  });

  it("two runs at once: one of them sends it, once", async () => {
    answers = [async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return ok();
    }];
    await Promise.all([emailRun(), emailRun(), emailRun()]);
    await emailRun();
    expect(keys).toEqual([`alert:${alertId}`]);
  });

  it("a run that stopped after Resend took the email: the next one uses the same key, so Resend sends nothing twice", async () => {
    answers = [ok];
    // As left by a run that crashed after its try: one try used, its claim over.
    await Notification.updateOne({ _id: alertId }, { $set: { "email.tries": 1, "email.claimedUntil": new Date(Date.now() - 1) } });
    await emailRun();
    expect(keys).toEqual([`alert:${alertId}`]);
  });
});
