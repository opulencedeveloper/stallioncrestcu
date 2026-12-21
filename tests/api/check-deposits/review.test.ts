import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GlCode } from "@/lib/server/account/enum";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditOutcome } from "@/lib/server/audit/enum";
import { CheckDeposit } from "@/lib/server/check-deposit/entity";
import { CheckDepositStatus, CheckRejectReason } from "@/lib/server/check-deposit/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { JournalType } from "@/lib/server/ledger/enum";
import { ledgerVerifier } from "@/lib/server/ledger/verifier";
import Notification from "@/lib/server/notification/entity";
import { NotificationKind } from "@/lib/server/notification/enum";
import { StaffRole } from "@/lib/server/staff/enum";
import { TransferUsage } from "@/lib/server/transfer/entity";
import { approve, approveDeposit, claim, depositOf, makeCheck, queue, reject, runCheckJobs, staffDeposit, submitDeposit, waitingCount } from "../../support/checks";
import { glBalance, goTo } from "../../support/external";
import { CookieJar } from "../../support/http";
import { moneyState } from "../../support/ledger";
import { createSignedInStaff } from "../../support/security";
import { createPayer, freshRateLimits } from "../../support/transfers";

const TIMEOUT = 180_000;

describe("staff review of check deposits (STAFF-005, D66)", () => {
  it("teller and compliance admin review; support is refused and audited; a member's token is not staff", async () => {
    const payer = await createPayer("Jordan", "Rivera");
    const { deposit } = await submitDeposit(payer, 250_00);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const admin = await createSignedInStaff(StaffRole.ComplianceAdmin);
    const support = await createSignedInStaff(StaffRole.Support);
    for (const staff of [teller, admin]) {
      const { status, queue: found } = await queue(staff);
      expect(status).toBe(200);
      expect(found!.deposits).toHaveLength(1);
      expect(found!.deposits[0]).toMatchObject({ amountCents: 250_00, accountType: "checking", memberName: "Jordan R.", status: CheckDepositStatus.Submitted, claim: null, wasRejected: false });
      expect(found!.deposits[0].memberNumber).toMatch(/^••••-[A-Z0-9]{4}$/);
      expect((await waitingCount(staff)).waiting).toBe(1);
    }
    expect((await queue(support)).status).toBe(403);
    expect((await waitingCount(support)).status).toBe(403);
    expect((await staffDeposit(support, deposit!.id)).status).toBe(403);
    expect((await claim(support, deposit!.id)).status).toBe(403);
    expect((await approve(support, deposit!.id, 250_00)).status).toBe(403);
    expect((await reject(support, deposit!.id, { reason: "other" })).status).toBe(403);
    expect(await AuditLog.countDocuments({ action: AuditAction.StaffPermissionDenied })).toBe(6);
    for (const jar of [payer.jar, new CookieJar()]) {
      expect((await queue({ jar })).status).toBe(401);
      expect((await claim({ jar }, deposit!.id)).status).toBe(401);
    }
    expect((await staffDeposit(teller, "0".repeat(16))).status).toBe(404);
  });

  it("a claim lasts 30 minutes: another reviewer sees it read only with who has it, then can take it", async () => {
    await goTo("2027-03-09", 10);
    const payer = await createPayer("Avery", "Sample");
    const { deposit } = await submitDeposit(payer, 250_00);
    const first = await createSignedInStaff(StaffRole.Teller);
    const second = await createSignedInStaff(StaffRole.Teller);
    const claimed = await claim(first, deposit!.id);
    expect(claimed.status).toBe(200);
    expect(claimed.deposit).toMatchObject({ status: CheckDepositStatus.InReview, canDecide: true, claim: { staffName: "Casey Placeholder", isMine: true } });
    const seen = await staffDeposit(second, deposit!.id);
    expect(seen.deposit).toMatchObject({ canDecide: false, claim: { isMine: false } });
    const taken = await claim(second, deposit!.id);
    expect([taken.status, taken.reason]).toEqual([409, "claimed_by_other"]);
    expect((await approve(second, deposit!.id, 250_00)).reason).toBe("claimed_by_other");
    expect((await reject(second, deposit!.id, { reason: "other" })).reason).toBe("claimed_by_other");
    expect((await depositOf(payer, deposit!.id)).deposit!.status).toBe(CheckDepositStatus.InReview);
    await goTo("2027-03-09", 10, 31);
    expect((await approve(first, deposit!.id, 250_00)).reason).toBe("not_claimed");
    expect((await claim(second, deposit!.id)).status).toBe(200);
    const audits = await AuditLog.find({ action: AuditAction.CheckDepositClaimed }).lean();
    expect(audits.map(({ outcome }) => outcome).sort()).toEqual([AuditOutcome.Failure, AuditOutcome.Success, AuditOutcome.Success].sort());
    expect(audits.every(({ ip, at }) => Boolean(ip) && Boolean(at))).toBe(true);
  });

  it("approving needs the amount read to equal the member's: otherwise refused, and rejected as Amount doesn't match", async () => {
    const payer = await createPayer("Avery", "Sample");
    const { deposit } = await submitDeposit(payer, 1_200_00);
    const teller = await createSignedInStaff();
    await claim(teller, deposit!.id);
    const before = await moneyState();
    const wrong = await approve(teller, deposit!.id, 1_200_01);
    expect([wrong.status, wrong.reason]).toEqual([422, "amount_mismatch"]);
    expect(await AuditLog.countDocuments({ action: AuditAction.CheckDepositApproveRefused })).toBe(1);
    expect(await moneyState()).toEqual({ ...before, audits: expect.any(Number) });
    const rejected = await reject(teller, deposit!.id, { reason: CheckRejectReason.AmountMismatch, note: "Read $1,200.01 on the check" });
    expect(rejected.status).toBe(200);
    expect(rejected.deposit).toMatchObject({ status: CheckDepositStatus.Rejected, rejectReason: "amount_mismatch", staffNote: "Read $1,200.01 on the check", decidedBy: expect.stringMatching(/\S/) });
    // The member sees the reason, never the note.
    const seen = await depositOf(payer, deposit!.id);
    expect(seen.deposit).toMatchObject({ status: CheckDepositStatus.Rejected, rejectReason: "amount_mismatch" });
    expect(JSON.stringify(seen.body)).not.toContain("1,200.01");
    const notice = (await Notification.findOne({ kind: NotificationKind.CheckDepositRejected }).lean())!;
    expect(notice.body).toBe("Your check deposit of $1,200.00 wasn't accepted: the amount doesn't match the check. No money was added.");
    expect(notice.email).toBeTruthy();
    expect(JSON.stringify(notice)).not.toContain("Read $1,200.01");
    // The day's limit has it back; no money, no hold.
    expect((await TransferUsage.findOne({}).lean())!.sentCents).toBe(0);
    expect(await moneyState()).toEqual({ ...before, audits: expect.any(Number) });
    // Decided: nothing more.
    expect((await claim(teller, deposit!.id)).reason).toBe("already_decided");
    expect((await approve(teller, deposit!.id, 1_200_00)).reason).toBe("already_decided");
  });

  it("refuses an unknown reason, a note over 500 characters and unknown fields", async () => {
    const payer = await createPayer("Avery", "Sample");
    const { deposit } = await submitDeposit(payer, 100_00);
    const teller = await createSignedInStaff();
    await claim(teller, deposit!.id);
    for (const body of [{ reason: "bounced" }, { reason: "other", note: "x".repeat(501) }, { reason: "other", extra: 1 }, {}]) expect((await reject(teller, deposit!.id, body)).status, JSON.stringify(body)).toBe(400);
    for (const amount of ["100", 0, -1, 1.5, null]) expect((await approve(teller, deposit!.id, amount)).status, String(amount)).toBe(400);
    expect((await approve(teller, deposit!.id, 100_00, { key: null })).status).toBe(400);
    expect((await approve(teller, deposit!.id, 100_00, { csrf: "missing" })).status).toBe(403);
    expect((await claim(teller, deposit!.id, { origin: "https://evil.example" })).status).toBe(403);
  });

  it("races: two reviewers claim at once, approve against reject, approve twice with one key and with two", async () => {
    const payer = await createPayer("Avery", "Sample");
    const [a, b] = [await createSignedInStaff(), await createSignedInStaff()];
    let { deposit } = await submitDeposit(payer, 300_00);
    const claims = await Promise.all([claim(a, deposit!.id), claim(b, deposit!.id)]);
    expect(claims.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = claims[0].status === 200 ? a : b;
    const [approved, rejected] = await Promise.all([approve(winner, deposit!.id, 300_00), reject(winner, deposit!.id, { reason: "other" })]);
    expect([approved.status, rejected.status].sort()).toEqual([200, 409]);
    expect(await Journal.countDocuments({ type: JournalType.CheckDeposit })).toBe(approved.status === 200 ? 1 : 0);

    ({ deposit } = await submitDeposit(payer, 400_00));
    await claim(a, deposit!.id);
    const key = randomUUID();
    const same = await Promise.all(Array.from({ length: 5 }, () => approve(a, deposit!.id, 400_00, { key })));
    expect(same.map(({ status }) => status)).toEqual(Array(5).fill(200));
    ({ deposit } = await submitDeposit(payer, 500_00));
    await claim(a, deposit!.id);
    const many = await Promise.all(Array.from({ length: 5 }, () => approve(a, deposit!.id, 500_00)));
    expect(many.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(many.filter(({ reason }) => reason === "already_decided")).toHaveLength(4);
    expect(await CheckDeposit.countDocuments({ status: CheckDepositStatus.Approved })).toBe(approved.status === 200 ? 3 : 2);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it("approves only when the amount read, the check's and the member's are the same (D101)", async () => {
    const payer = await createPayer("Avery", "Sample");
    const teller = await createSignedInStaff();
    const { check } = await makeCheck(payer, 125_00);
    const { deposit } = await submitDeposit(payer, 152_00, { check: check!.id });
    await claim(teller, deposit!.id);
    for (const read of [125_00, 152_00, 100_00]) {
      const answer = await approve(teller, deposit!.id, read);
      expect([answer.status, answer.reason]).toEqual([422, "amount_mismatch"]);
      expect((answer.body.data as { field: string }).field).toBe("amountCents");
    }
    expect(await Journal.countDocuments({ type: JournalType.CheckDeposit })).toBe(0);
  });

  it("a check deposited before and rejected: staff see when, with the earlier deposit; the first one doesn't", async () => {
    await goTo("2027-03-09", 9);
    const payer = await createPayer("Avery", "Sample");
    const teller = await createSignedInStaff();
    const first = await submitDeposit(payer, 100_00);
    await claim(teller, first.deposit!.id);
    // 11:30 PM in New York is the next day in UTC: the New York date counts.
    await goTo("2027-03-09", 23, 30);
    await claim(teller, first.deposit!.id);
    await reject(teller, first.deposit!.id, { reason: "amount_mismatch" });
    await goTo("2027-03-10", 9);
    const second = await submitDeposit(payer, 100_00, { check: first.checkId });
    const { deposit } = await staffDeposit(teller, second.deposit!.id);
    expect(deposit).toMatchObject({ wasRejected: true, earlierRejection: { id: first.deposit!.id, rejectedOn: "2027-03-09" }, check: { id: first.checkId, amountCents: 100_00 } });
    expect((await queue(teller)).queue!.deposits.map(({ wasRejected }) => wasRejected)).toEqual([true]);
    expect((await staffDeposit(teller, first.deposit!.id)).deposit).toMatchObject({ wasRejected: false, earlierRejection: null });
    // The member isn't told the staff's side of it.
    expect(JSON.stringify((await depositOf(payer, second.deposit!.id)).body)).not.toMatch(/earlierRejection|wasRejected|staffNote/);
    expect((await approveDeposit(teller, second.deposit!.id, 100_00)).status).toBe(200);
  });

  it("20 approvals at once, then 20 collections: CHECK_CLEARING takes each exactly once", async () => {
    await goTo("2027-03-09", 10);
    const payers = await Promise.all(Array.from({ length: 20 }, (_, i) => createPayer("Avery", `Sample${String.fromCharCode(97 + i)}`)));
    const deposits = await Promise.all(payers.map(async (payer) => (await submitDeposit(payer, 100_00)).deposit!.id));
    const staff = await Promise.all(Array.from({ length: 4 }, () => createSignedInStaff()));
    const answers = await Promise.all(deposits.map((id, i) => approveDeposit(staff[i % 4], id, 100_00)));
    expect(answers.map(({ status }) => status)).toEqual(Array(20).fill(200));
    expect(await glBalance(GlCode.CheckClearing)).toBe(20 * 100_00);
    await goTo("2027-03-11", 0, 5);
    const [collected] = await runCheckJobs();
    expect(collected.done).toBe(20);
    expect(await glBalance(GlCode.CheckClearing)).toBe(0);
    expect(await Journal.countDocuments({ type: JournalType.CheckCollection })).toBe(20);
    expect((await ledgerVerifier.run()).problems).toEqual([]);
  }, TIMEOUT);

  it("the queue is oldest first and paged", async () => {
    await goTo("2027-03-09", 9);
    const payer = await createPayer("Avery", "Sample");
    const ids = [];
    for (let i = 0; i < 22; i++) {
      await goTo("2027-03-09", 9, i + 1);
      // Past the hourly limit of new checks, which isn't what this checks.
      await freshRateLimits();
      ids.push((await submitDeposit(payer, 100 + i)).deposit!.id);
    }
    const teller = await createSignedInStaff();
    const first = (await queue(teller)).queue!;
    expect([first.waiting, first.page, first.pages, first.deposits.length]).toEqual([22, 1, 2, 20]);
    expect(first.deposits.map(({ id }) => id)).toEqual(ids.slice(0, 20));
    expect((await queue(teller, "?page=2")).queue!.deposits.map(({ id }) => id)).toEqual(ids.slice(20));
    for (const query of ["?page=0", "?page=x", "?extra=1"]) expect((await queue(teller, query)).status, query).toBe(400);
  }, TIMEOUT);
});
