import mongoose from "mongoose";
import { AccountType, GlCode } from "@/lib/server/account/enum";
import Account from "@/lib/server/account/entity";
import type { OpeningDeposits } from "@/lib/server/account/interface";
import { accountService } from "@/lib/server/account/service";
import { AuditActorType } from "@/lib/server/audit/enum";
import { LedgerEntry } from "@/lib/server/ledger/entity";
import { EntrySide, JournalType } from "@/lib/server/ledger/enum";
import type { IPostRequest } from "@/lib/server/ledger/interface";
import { ledgerService } from "@/lib/server/ledger/service";

// Set to true in a test that breaks the ledger on purpose, so the check
// after it (vitest.setup.ts) is left out once.
export const ledgerCheck = { skipNext: false };

export const DEPOSITS: OpeningDeposits = { [AccountType.Checking]: 5_000_00, [AccountType.Savings]: 10_000_00 };
const SYSTEM = { type: AuditActorType.System };
let keys = 0;

export const newKey = () => `test:${++keys}`;

// Accounts for a made-up member id, through the real service.
export async function openAccounts(deposits: OpeningDeposits = DEPOSITS, openedOn?: string) {
  const memberId = new mongoose.Types.ObjectId().toString();
  await ledgerService.transaction((session) => accountService.open(memberId, deposits, session, openedOn));
  return { memberId, ...(await accountsOf(memberId)) };
}

export async function accountsOf(memberId: string) {
  const [checking, savings] = await accountService.listForMember(memberId);
  return { checking, savings };
}

export const account = async (id: string) => (await Account.findById(id).lean())!;
export const funding = async () => (await Account.findOne({ glCode: GlCode.DemoFunding }).lean())!;
export const entriesOf = (accountId: string) => LedgerEntry.find({ accountId }).sort({ accountVersion: 1 }).lean();

// Own-account journals like E2.
export function transferRequest(fromId: string, toId: string, amountCents: number, extra: Partial<IPostRequest> = {}): IPostRequest {
  return {
    type: JournalType.InternalTransfer,
    memo: "Between own accounts",
    initiator: SYSTEM,
    idempotencyKey: newKey(),
    entries: [
      { accountId: fromId, side: EntrySide.Debit, amountCents },
      { accountId: toId, side: EntrySide.Credit, amountCents },
    ],
    ...extra,
  };
}

export const post = (request: IPostRequest) => ledgerService.transaction((session) => ledgerService.post(request, session));
export const transfer = (fromId: string, toId: string, amountCents: number, extra?: Partial<IPostRequest>) => post(transferRequest(fromId, toId, amountCents, extra));

// Everything a failed posting could have left behind.
export async function moneyState() {
  const db = mongoose.connection.db!;
  const [journals, entries, audits, holds] = await Promise.all(["journals", "ledger_entries", "audit_logs", "holds"].map((name) => db.collection(name).countDocuments()));
  const accounts = await db.collection("accounts").find({}, { projection: { balanceCents: 1, holdsCents: 1, version: 1 } }).sort({ _id: 1 }).toArray();
  return { journals, entries, audits, holds, accounts: accounts.map((row) => [String(row._id), row.balanceCents, row.holdsCents, row.version]) };
}
