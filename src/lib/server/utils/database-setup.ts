import AuditLog from "../audit/entity";
import Account from "../account/entity";
import EmailOutbox from "../demo-inbox/entity";
import Device from "../device/entity";
import Hold from "../hold/entity";
import { Journal, LedgerEntry } from "../ledger/entity";
import SignInLock from "../lockout/entity";
import Member from "../member/entity";
import Notification from "../notification/entity";
import PendingSignIn from "../pending-sign-in/entity";
import RateLimit from "../rate-limit/entity";
import Session from "../session/entity";
import Staff from "../staff/entity";

const MODELS = [
  Account, AuditLog, Device, EmailOutbox, Hold, Journal, LedgerEntry,
  Member, Notification, PendingSignIn, RateLimit, Session, SignInLock, Staff,
];

// Every collection with all its indexes, before the first read or write.
// The ledger relies on its unique indexes (one account version, one
// idempotency key, one reversal), so a failure here stops the connection.
export async function prepareDatabase() {
  await Promise.all(MODELS.map((model) => model.createCollection()));
  await Promise.all(MODELS.map((model) => model.createIndexes()));
}
