import AuditLog from "../audit/entity";
import Card from "../card/entity";
import Account from "../account/entity";
import Device from "../device/entity";
import EmailOutbox, { EmailDay } from "../email/entity";
import FeeDecision from "../fee/entity";
import Hold from "../hold/entity";
import { InterestAccrual, InterestPosting } from "../interest/entity";
import { JobLock, JobRun } from "../job/entity";
import { Journal, LedgerEntry } from "../ledger/entity";
import IdempotencyKey from "../idempotency/entity";
import LinkedAccount from "../linked-account/entity";
import SignInLock from "../lockout/entity";
import Member from "../member/entity";
import Notification from "../notification/entity";
import Payee from "../payee/entity";
import PendingSignIn from "../pending-sign-in/entity";
import RateLimit from "../rate-limit/entity";
import { Schedule, ScheduleDate } from "../schedule/entity";
import Session from "../session/entity";
import Staff from "../staff/entity";
import { P2pRecipient, RecipientConfirmation, Transfer, TransferUsage } from "../transfer/entity";
import { Dispute } from "../dispute/entity";
import { JournalClaim } from "../ledger/claim";
import { ReversalRequest } from "../reversal/entity";

const MODELS = [
  Account, AuditLog, Card, Device, EmailDay, EmailOutbox, FeeDecision, Hold, InterestAccrual, InterestPosting, IdempotencyKey, JobLock, JobRun, Journal, LedgerEntry,
  LinkedAccount, Member, Notification, Payee, P2pRecipient, PendingSignIn, RateLimit, RecipientConfirmation, Schedule, ScheduleDate, Session,
  SignInLock, Staff, Transfer, TransferUsage,
  // Phase 6B: their unique indexes keep one request per journal, one dispute
  // per entry and 10 open disputes per member under parallel requests.
  Dispute, JournalClaim, ReversalRequest,
];

// Every collection with all its indexes, before the first read or write.
// The ledger relies on its unique indexes (one account version, one
// idempotency key, one reversal), so a failure here stops the connection.
export async function prepareDatabase() {
  await Promise.all(MODELS.map((model) => model.createCollection()));
  await replaceOnePerTypeIndex();
  await dropOldLinkedAccountIndex();
  await Promise.all(MODELS.map((model) => model.createIndexes()));
}

// Phase 5B: the one-checking-and-one-savings index leaves certificates out
// (D60). A database made before it has the same keys without the type
// filter, which would refuse a member's second certificate; it is dropped
// once, and createIndexes builds the new one. The index is gone only
// between the two statements, before the app takes any request.
async function replaceOnePerTypeIndex() {
  const indexes = await Account.collection.indexes();
  const old = indexes.find(({ name, partialFilterExpression }) => name === "memberId_1_type_1" && !partialFilterExpression?.type);
  if (old) await Account.collection.dropIndex("memberId_1_type_1");
}

// Phase 7B: the index of the list of ready-made accounts (D51). Records have
// no sampleId any more, so it would allow one account per bank. The old form
// of the record was never used outside tests, so nothing else changes.
async function dropOldLinkedAccountIndex() {
  const name = "memberId_1_bankId_1_sampleId_1";
  if ((await LinkedAccount.collection.indexes()).some((index) => index.name === name)) await LinkedAccount.collection.dropIndex(name);
}
