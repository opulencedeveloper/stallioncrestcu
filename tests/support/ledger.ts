import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { GlCode } from "@/lib/server/account/enum";
import Account from "@/lib/server/account/entity";
import type { OpeningDeposits } from "@/lib/server/account/interface";
import { accountService } from "@/lib/server/account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "@/lib/server/audit/enum";
import { auditService } from "@/lib/server/audit/service";
import { HoldReason, StaffHoldReason } from "@/lib/server/hold/enum";
import { LedgerEntry } from "@/lib/server/ledger/entity";
import { EntrySide, JournalType } from "@/lib/server/ledger/enum";
import type { IPostRequest } from "@/lib/server/ledger/interface";
import { ledgerService } from "@/lib/server/ledger/service";
import { P2pRecipient, Transfer, TransferUsage } from "@/lib/server/transfer/entity";
import { TransferKind, TransferStatus } from "@/lib/server/transfer/enum";
import { DEPOSITS } from "./ledger-deposits";

export { DEPOSITS };

// Set to true in a test that breaks the ledger on purpose, so the check
// after it (vitest.setup.ts) is left out once.
// `directPostings`: the test posted transfer journals straight through the
// ledger service (transferRequest below), so they have no transfer on
// purpose, and only that is not reported. The app's own way is
// transferService; a past one is recordTransfer. The same for a reversal of
// such a journal straight through ledgerService.reverse: it has no staff
// request (D75; the app's own way is reversalService).
export const ledgerCheck = { skipNext: false, directPostings: false };
export const WITHOUT_TRANSFER = / without its transfer$|: no posted reversal request$/;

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
  ledgerCheck.directPostings = true;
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

export interface RecordedTransfer {
  memberId: string;
  fromId: string;
  toId: string;
  amountCents: number;
  memo?: string;
  effectiveDate?: string;
  // To another member for the first time, at noon UTC on that date.
  firstTo?: { memberId: string; name: string; senderName: string };
}

// A transfer complete with its transfer and audit records, as
// transferService writes them, but on any date and with any memo. To
// another member also with the limit records (D40, D47).
export function recordTransfer({ memberId, fromId, toId, amountCents, memo = "Between own accounts", effectiveDate, firstTo }: RecordedTransfer) {
  const kind = firstTo ? TransferKind.P2p : TransferKind.Internal;
  const at = firstTo && { createdAt: new Date(`${effectiveDate}T12:00:00Z`) };
  const transferId = new mongoose.Types.ObjectId();
  const initiator = { type: AuditActorType.Member, id: memberId };
  const idempotencyKey = randomUUID();
  return ledgerService.transaction(async (session) => {
    const { journal } = await ledgerService.post(
      {
        type: firstTo ? JournalType.P2pTransfer : JournalType.InternalTransfer,
        memo,
        effectiveDate,
        initiator,
        relatedId: transferId.toString(),
        idempotencyKey: `transfer:${memberId}:${idempotencyKey}`,
        entries: [
          { accountId: fromId, side: EntrySide.Debit, amountCents, ...(firstTo && { description: `To ${firstTo.name}` }) },
          { accountId: toId, side: EntrySide.Credit, amountCents, ...(firstTo && { description: `From ${firstTo.senderName}` }) },
        ],
      },
      session,
    );
    if (firstTo) {
      await TransferUsage.create([{ memberId, kind, date: journal.effectiveDate, sentCents: amountCents, count: 1 }], { session });
      await P2pRecipient.create([{ memberId, recipientMemberId: firstTo.memberId, firstTransferId: transferId, firstDayCents: amountCents, ...at }], { session });
    }
    await Transfer.create(
      [
        {
          _id: transferId,
          reference: journal.reference,
          kind,
          ...(firstTo && { recipientMemberId: firstTo.memberId, recipientName: firstTo.name, ...at }),
          status: TransferStatus.Posted,
          memberId,
          fromAccountId: fromId,
          toAccountId: toId,
          amountCents,
          overdraftCents: 0,
          effectiveDate: journal.effectiveDate,
          journalIds: [journal._id],
          idempotencyKey,
          requestHash: "recorded",
        },
      ],
      { session },
    );
    await auditService.record(
      { actor: initiator, action: AuditAction.TransferPosted, outcome: AuditOutcome.Success, target: { type: AuditTargetType.Transfer, id: transferId.toString() } },
      session,
    );
    return journal;
  });
}

// Everything a failed posting could have left behind.
export async function moneyState() {
  const db = mongoose.connection.db!;
  const [journals, entries, audits, holds] = await Promise.all(["journals", "ledger_entries", "audit_logs", "holds"].map((name) => db.collection(name).countDocuments()));
  const accounts = await db.collection("accounts").find({}, { projection: { balanceCents: 1, holdsCents: 1, version: 1 } }).sort({ _id: 1 }).toArray();
  return { journals, entries, audits, holds, accounts: accounts.map((row) => [String(row._id), row.balanceCents, row.holdsCents, row.version]) };
}

// A staff hold as staff place it (D69): ledger:verify checks who and why.
// Tests that only need money set aside use this through holdService.
export const STAFF_ACTOR = { type: AuditActorType.Staff, id: "6a0000000000000000000001" };
export const staffHoldRequest = (accountId: string, amountCents: number) => ({
  accountId,
  amountCents,
  reason: HoldReason.Staff,
  staffReason: StaffHoldReason.AccountReview,
  placedBy: STAFF_ACTOR,
});
