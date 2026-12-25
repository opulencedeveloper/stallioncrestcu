import { expect, vi } from "vitest";
import { GET as dueGet, POST as duePost } from "@/app/api/internal/jobs/due/route";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import Account from "@/lib/server/account/entity";
import { AccountStatus } from "@/lib/server/account/enum";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { Check } from "@/lib/server/check-deposit/entity";
import Member from "@/lib/server/member/entity";
import { ANONYMOUS } from "../../../support/audit-coverage";
import { reach } from "../../../support/audit-coverage";
import { openCertificate } from "../../../support/certificates";
import { approve, claim, makeCheck, submitDeposit } from "../../../support/checks";
import { link, NO_ACCOUNT, OUT, runThrough, submit, WORKS } from "../../../support/external";
import { ABROAD_CLOSED, sendAbroad } from "../../../support/international";
import { call } from "../../../support/http";
import { application } from "../../../support/members";
import { addPayee, payBill } from "../../../support/payees";
import { createSchedule, ownMonthly } from "../../../support/schedules";
import { createSignedInStaff } from "../../../support/security";
import { placeHold, publicIdOf } from "../../../support/staff-members";
import { createPayer } from "../../../support/transfers";
import { StaffRole } from "@/lib/server/staff/enum";
import type { Case } from "./auth";

const SECRET = "coverage-job-secret-0123456789abcdef";
const fresh = () => JobLock.deleteMany({});

export const jobCases: Record<string, Case> = {
  "GET /api/internal/jobs/due": async (probe) => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    try {
      expect((await call(dueGet, "/api/internal/jobs/due?jobs=hold-release", { headers: { authorization: `Bearer ${SECRET}`, ...probe.as(ANONYMOUS, { session: false }) } })).status).toBe(200);
      expect((await call(dueGet, "/api/internal/jobs/due", { headers: { authorization: "Bearer wrong-secret-for-the-coverage-test", ...probe.as(ANONYMOUS, { session: false }) } })).status).toBe(401);
    } finally {
      vi.unstubAllEnvs();
    }
  },
  "POST /api/internal/jobs/due": async (probe) => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    try {
      expect((await call(duePost, "/api/internal/jobs/due?jobs=hold-release", { method: "POST", headers: { authorization: `Bearer ${SECRET}`, ...probe.as(ANONYMOUS, { session: false }) } })).status).toBe(200);
      expect((await call(duePost, "/api/internal/jobs/due", { method: "POST", headers: { authorization: "Bearer wrong-secret-for-the-coverage-test", ...probe.as(ANONYMOUS, { session: false }) } })).status).toBe(401);
    } finally {
      vi.unstubAllEnvs();
    }
  },

  "job schedules": async (probe) => {
    await reach("2027-03-08", 10);
    const rich = await createPayer("Avery", "Sample", { checking: 100000 });
    const poor = await createPayer("Riley", "Example", { checking: 100 });
    await createSchedule(rich, ownMonthly(rich, "2027-03-09"));
    await createSchedule(poor, ownMonthly(poor, "2027-03-09"));
    await createSchedule(rich, { ...ownMonthly(rich, "2027-03-09"), frequency: "once", monthDay: undefined, end: undefined });
    await reach("2027-03-09", 1);
    await fresh();
    await probe.job(JobName.Schedules);
  },
  "job ach-cutoff": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { linked } = await link(who);
    await submit(who, OUT, linked.id, 1000);
    await submit(who, "external_in", linked.id, 2000);
    const { payee } = await addPayee(who);
    await payBill(who, payee.id, 1500);
    await sendAbroad(who, 1200);
    const frozen = await createPayer("Jordan", "Example", { checking: 100000 });
    const other = await link(frozen);
    await submit(frozen, OUT, other.linked.id, 1000);
    const { payee: payee2 } = await addPayee(frozen);
    await payBill(frozen, payee2.id, 1000);
    await sendAbroad(frozen, 1200);
    await Account.collection.updateOne({ publicId: frozen.checking.publicId }, { $set: { status: AccountStatus.Frozen } });
    await reach("2027-03-08", 16);
    await fresh();
    await probe.job(JobName.AchCutoff);
  },
  "job ach-settlement": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { linked } = await link(who);
    const { transfer } = await submit(who, OUT, linked.id, 1000);
    const { payee } = await addPayee(who);
    const bill = await payBill(who, payee.id, 1500);
    await sendAbroad(who, 1200);
    await runThrough(transfer!.reference, "cutoff");
    void bill;
    await reach("2027-03-09", 6);
    await fresh();
    await probe.job(JobName.AchSettlement);
  },
  "job ach-returns": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { linked } = await link(who, NO_ACCOUNT);
    const { transfer } = await submit(who, OUT, linked.id, 1000);
    const { payee } = await addPayee(who, ["corvaline-mobile", "3304"]);
    await payBill(who, payee.id, 1500);
    await sendAbroad(who, 1200, { body: { iban: ABROAD_CLOSED } });
    await runThrough(transfer!.reference, "settled");
    await reach("2027-03-10", 6);
    await fresh();
    await probe.job(JobName.AchReturns);
    void WORKS;
  },
  "job check-collection": async (probe) => {
    await reach("2027-03-09", 10);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const who = await createPayer();
    const { deposit } = await submitDeposit(who, 120000);
    await claim(teller, deposit!.id);
    await approve(teller, deposit!.id, 120000);
    await reach("2027-03-11", 6);
    await fresh();
    await probe.job(JobName.CheckCollection);
  },
  "job hold-release": async (probe) => {
    await reach("2027-03-08", 10);
    const teller = await createSignedInStaff(StaffRole.Teller);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    await placeHold(teller, await publicIdOf(who.id), { accountId: who.checking.publicId, amountCents: 1000, reason: "account_review", until: "2027-03-10" });
    const { deposit } = await submitDeposit(who, 120000);
    await claim(teller, deposit!.id);
    await approve(teller, deposit!.id, 120000);
    const { linked } = await link(who);
    const incoming = await submit(who, "external_in", linked.id, 2000);
    await runThrough(incoming.transfer!.reference, "settled");
    await reach("2027-03-12", 6);
    await fresh();
    await probe.job(JobName.HoldRelease);
  },
  "job unfinished-applications": async (probe) => {
    const input = application();
    expect((await call(signUp, "/api/v1/auth/sign-up", { method: "POST", body: input })).status).toBe(201);
    await Member.collection.updateOne({ email: input.email }, { $set: { "emailVerification.sentAt": new Date(Date.now() - 8 * 86_400_000) } });
    await fresh();
    await probe.job(JobName.UnfinishedApplications);
  },
  "job interest-accrual": async (probe) => {
    await reach("2027-03-08", 10);
    await createPayer("Avery", "Sample", { savings: 100000 });
    await reach("2027-03-10", 3);
    await fresh();
    await probe.job(JobName.InterestAccrual);
  },
  "job interest-posting": async (probe) => {
    await reach("2027-03-08", 10);
    await createPayer("Avery", "Sample", { savings: 10_000_000 });
    await reach("2027-04-01", 3);
    await fresh();
    await probe.job(JobName.InterestAccrual);
    probe.shots.pop();
    await fresh();
    await probe.job(JobName.InterestPosting);
  },
  "job certificate-notice": async (probe) => {
    await reach("2027-01-31", 10);
    const who = await createPayer("Avery", "Sample", { savings: 1_000_000 });
    await openCertificate(who, 500_000);
    await reach("2028-01-01", 3);
    await fresh();
    await probe.job(JobName.CertificateNotice);
  },
  "job certificate-maturity": async (probe) => {
    await reach("2027-01-31", 10);
    const who = await createPayer("Avery", "Sample", { savings: 2_000_000 });
    await openCertificate(who, 500_000, { action: "move", to: who.checking.publicId! });
    await openCertificate(who, 500_000, { action: "renew" });
    await reach("2028-01-31", 3);
    await fresh();
    await probe.job(JobName.InterestAccrual);
    probe.shots.pop();
    await fresh();
    await probe.job(JobName.CertificateMaturity);
  },
  "job monthly-fee": async (probe) => {
    await reach("2027-01-15", 10);
    await createPayer("Avery", "Sample", { checking: 10000 });
    await reach("2027-03-01", 3);
    await fresh();
    await probe.job(JobName.MonthlyFee);
  },
  "job unused-checks": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer();
    await makeCheck(who);
    expect(await Check.countDocuments({})).toBe(1);
    await reach("2027-03-10", 10);
    await fresh();
    await probe.job(JobName.UnusedChecks);
  },
};
