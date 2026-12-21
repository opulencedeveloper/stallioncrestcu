import mongoose from "mongoose";
import type { OpeningDeposits } from "@/lib/server/account/interface";
import { accountService } from "@/lib/server/account/service";
import { ledgerService } from "@/lib/server/ledger/service";
import Member from "@/lib/server/member/entity";
import { Citizenship, Eligibility, EmploymentStatus } from "@/lib/server/member/enum";
import { memberService } from "@/lib/server/member/service";
import { connectDB } from "@/lib/server/utils/db";
import { password as passwords } from "@/lib/server/utils/password";
import { DEPOSITS, recordTransfer } from "./ledger";
import { numberedSsn } from "./ssn";

// History older than today, for tests and walkthroughs only, and only
// through ledgerService, with the transfer records that belong to them.
// Refuses every other database.
function assertPractice() {
  const name = mongoose.connection.db?.databaseName ?? "";
  if (!/_(test|walkthrough)$/.test(name)) throw new Error(`Refusing to post test history in "${name}"`);
}

export interface PastTransfer {
  date: string;
  amountCents: number;
  memo: string;
  // Out of savings, into checking.
  toChecking?: boolean;
}

export interface PastMember {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  openedOn: string;
  transfers: PastTransfer[];
  deposits?: OpeningDeposits;
  // A member from before Phase 7B, who hasn't finished their details (D98).
  withoutDetails?: boolean;
}

// A verified member whose accounts opened on a past date, with own-account
// transfers like E2. Transfers must be in date order. Because dates never go
// back on any account (D36), and opening deposits share one funding account,
// create these before anyone signs up today.
export async function createPastMember({ transfers, openedOn, deposits = DEPOSITS, withoutDetails, ...person }: PastMember) {
  await connectDB();
  assertPractice();
  const { password, ...profile } = person;
  const passwordHash = await passwords.hash(password);
  const member = await ledgerService.transaction(async (session) => {
    const created = await memberService.createVerified(
      { ...profile, passwordHash, dateOfBirth: "1990-04-12", phone: "212-555-0142", address: { line1: "100 Example Street", city: "Springfield", state: "IL", zip: "62701" } },
      session,
    );
    if (!withoutDetails) {
      // Pair 23 is used by nothing else in tests (support/ssn.ts).
      const ssn = numberedSsn(await Member.countDocuments().session(session), 23).replace(/-/g, "");
      const refusal = await memberService.addIdentity(
        created.id,
        { ssn, citizenship: Citizenship.UsCitizen, employmentStatus: EmploymentStatus.Retired, eligibility: Eligibility.Community, acceptTerms: true, acceptElectronicDocuments: true },
        session,
      );
      if (refusal) throw new Error(`Identity details refused: ${refusal}`);
    }
    await accountService.open(created.id, deposits, session, openedOn);
    return created;
  });
  const [checking, savings] = await accountService.listForMember(member.id);
  for (const { date, amountCents, memo, toChecking } of transfers) {
    const [from, to] = toChecking ? [savings, checking] : [checking, savings];
    await recordTransfer({ memberId: member.id, fromId: from.id, toId: to.id, amountCents, memo, effectiveDate: date });
  }
  return { memberId: member.id, checking, savings };
}
