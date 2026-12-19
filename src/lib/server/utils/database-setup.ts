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

const MODELS = [
  Account, AuditLog, Card, Device, EmailDay, EmailOutbox, FeeDecision, Hold, InterestAccrual, InterestPosting, IdempotencyKey, JobLock, JobRun, Journal, LedgerEntry,
  LinkedAccount, Member, Notification, Payee, P2pRecipient, PendingSignIn, RateLimit, RecipientConfirmation, Schedule, ScheduleDate, Session,
  SignInLock, Staff, Transfer, TransferUsage,
];

// Every collection with all its indexes, before the first read or write.
// The ledger relies on its unique indexes (one account version, one
// idempotency key, one reversal), so a failure here stops the connection.
export async function prepareDatabase() {
  await Promise.all(MODELS.map((model) => model.createCollection()));
  await Promise.all(MODELS.map((model) => model.createIndexes()));
}
