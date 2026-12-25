import { randomUUID } from "node:crypto";
import { PUT as setProtection } from "@/app/api/v1/accounts/[id]/overdraft-protection/route";
import { GET as listAccounts } from "@/app/api/v1/accounts/route";
import { GET as history } from "@/app/api/v1/accounts/[id]/transactions/route";
import { POST as sendInternal } from "@/app/api/v1/transfers/internal/route";
import { POST as sendToMember } from "@/app/api/v1/transfers/member/route";
import { POST as findRecipient } from "@/app/api/v1/transfers/recipient/route";
import { AuditAction, AuditActorType } from "@/lib/server/audit/enum";
import AuditLog from "@/lib/server/audit/entity";
import { holdService } from "@/lib/server/hold/service";
import { EntrySide, JournalType } from "@/lib/server/ledger/enum";
import { ledgerService } from "@/lib/server/ledger/service";
import { memberService } from "@/lib/server/member/service";
import RateLimit from "@/lib/server/rate-limit/entity";
import { P2pRecipient, Transfer } from "@/lib/server/transfer/entity";
import type { IRecipientDto, ITransferDto } from "@/lib/server/transfer/interface";
import { account, accountsOf, funding, newKey, STAFF_ACTOR, staffHoldRequest } from "./ledger";
import { call, CookieJar, type CallOptions } from "./http";
import { createVerifiedMember } from "./members";

const SYSTEM = { type: AuditActorType.System };

export type Payer = Awaited<ReturnType<typeof createPayer>>;
let people = 0;

// A signed-in member with accounts, and more money when the test needs it.
export async function createPayer(firstName = "Avery", lastName = "Sample", money: { checking?: number; savings?: number } = {}) {
  people += 1;
  const ip = `198.51.100.${20 + (people % 200)}`;
  const { jar, input } = await createVerifiedMember(new CookieJar(), { firstName, lastName }, ip);
  const found = (await memberService.findByEmail(input.email))!;
  const { checking, savings } = await accountsOf(found.id);
  // New members open at $0.00 (owner, 2026-12-25); a payer starts with
  // $1,000.00 and $2,000.00 unless the test asks for other balances.
  const balances = { checking: 1_000_00, savings: 2_000_00, ...money };
  for (const [target, cents] of [[checking, balances.checking], [savings, balances.savings]] as const) {
    await setBalance(target.id, cents);
  }
  return { jar, ip, email: input.email, id: found.id as string, number: memberService.memberNumber(found), checking, savings };
}

// To an exact balance, through the ledger like everything else.
export async function setBalance(accountId: string, cents: number) {
  const difference = cents - (await account(accountId)).balanceCents;
  if (!difference) return;
  const [debit, credit] = difference > 0 ? [String((await funding())._id), accountId] : [accountId, String((await funding())._id)];
  await ledgerService.transaction((session) =>
    ledgerService.post(
      {
        type: JournalType.OpeningDeposit,
        memo: "Opening deposit",
        initiator: SYSTEM,
        idempotencyKey: newKey(),
        entries: [
          { accountId: debit, side: EntrySide.Debit, amountCents: Math.abs(difference) },
          { accountId: credit, side: EntrySide.Credit, amountCents: Math.abs(difference) },
        ],
      },
      session,
    ),
  );
}

export const hold = (accountId: string, amountCents: number) => ledgerService.transaction((session) => holdService.place(staffHoldRequest(accountId, amountCents), session));
export const release = (holdId: string) => ledgerService.transaction((session) => holdService.release(holdId, STAFF_ACTOR, session));

type Extra = Partial<CallOptions> & { key?: string | null };

export interface Refused { reason?: string; field?: string; availableCents?: number; limitCents?: number; leftTodayCents?: number }

const money = async (handler: typeof sendInternal, path: string, who: Payer, body: unknown, { key = randomUUID(), headers, ...extra }: Extra = {}) => {
  const answer = await call(handler, `/api/v1/transfers/${path}`, {
    method: "POST",
    body,
    jar: who.jar,
    ip: who.ip,
    headers: { ...(key !== null && { "idempotency-key": key }), ...headers },
    ...extra,
  });
  const data = answer.body.data as { transfer?: ITransferDto } & Refused;
  return { ...answer, transfer: data?.transfer, refused: data as Refused };
};

export const sendOwn = (who: Payer, amountCents: unknown, { from = who.checking.publicId, to = who.savings.publicId, body = {}, ...extra }: Extra & { from?: unknown; to?: unknown; body?: object } = {}) =>
  money(sendInternal, "internal", who, { fromAccountId: from, toAccountId: to, amountCents, ...body }, extra);

export const pay = (who: Payer, confirmation: unknown, amountCents: unknown, { from = who.checking.publicId, note, body = {}, ...extra }: Extra & { from?: unknown; note?: unknown; body?: object } = {}) =>
  money(sendToMember, "member", who, { fromAccountId: from, confirmation, amountCents, ...(note !== undefined && { note }), ...body }, extra);

export async function find(who: Payer, recipient: unknown, extra: Partial<CallOptions> = {}) {
  const answer = await call(findRecipient, "/api/v1/transfers/recipient", { method: "POST", body: { recipient }, jar: who.jar, ip: who.ip, ...extra });
  return { ...answer, found: answer.body.data as IRecipientDto };
}

// Finds the recipient, then pays, as the pages do.
export async function payMember(who: Payer, recipient: Payer, amountCents: number, extra: Parameters<typeof pay>[3] = {}) {
  const { found } = await find(who, recipient.email);
  return pay(who, found.confirmation, amountCents, extra);
}

// As if everything these two sent to each other happened that long ago, so
// the limit for someone new (D47) ended or is about to.
export async function ageRecipient(who: Payer, recipient: Payer, ms: number) {
  const back = [{ $set: { createdAt: { $subtract: ["$createdAt", ms] } } }];
  const pair = { memberId: who.checking.memberId, recipientMemberId: recipient.checking.memberId };
  await P2pRecipient.collection.updateMany(pair, back);
  await Transfer.collection.updateMany(pair, back);
}

// Someone this member first paid more than a day ago: `firstCents`, then.
export async function payLongAgo(who: Payer, recipient: Payer, firstCents = 1, extra: Parameters<typeof pay>[3] = {}) {
  const first = await payMember(who, recipient, firstCents, extra);
  if (first.status !== 201) throw new Error(`The first transfer was refused: ${first.refused?.reason}`);
  await ageRecipient(who, recipient, 25 * 3600_000);
}

export const protect = (who: Payer, enabled: unknown = true, { id = who.checking.publicId!, ...extra }: Partial<CallOptions> & { id?: string } = {}) =>
  call(setProtection, `/api/v1/accounts/${id}/overdraft-protection`, { method: "PUT", body: { enabled }, jar: who.jar, ip: who.ip, params: { id }, ...extra });

export async function rowsOf(who: Payer, accountId: string, query = "") {
  const { body } = await call(history, `/api/v1/accounts/${accountId}/transactions${query}`, { jar: who.jar, ip: who.ip, params: { id: accountId } });
  return (body.data as { transactions: { memo: string; type: string; direction: string; amountCents: number; balanceAfterCents: number; reference: string }[] }).transactions;
}

export const accountsSeenBy = (who: Payer) => call(listAccounts, "/api/v1/accounts", { jar: who.jar, ip: who.ip });

// Balance, holds and version of both accounts.
export async function standing(who: Payer) {
  const [checking, savings] = [await account(who.checking.id), await account(who.savings.id)];
  return { checking: checking.balanceCents, savings: savings.balanceCents, versions: [checking.version, savings.version] };
}

// As if the limit's window had passed.
export const freshRateLimits = () => RateLimit.collection.deleteMany({});

export const refusals = async () => (await AuditLog.find({ action: AuditAction.TransferRefused }).sort({ seq: 1 }).lean()).map((record) => record.reason);
