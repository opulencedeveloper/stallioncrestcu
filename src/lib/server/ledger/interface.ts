import { HydratedDocument, Types } from "mongoose";
import { AuditActorType } from "../audit/enum";
import { Currency, EntrySide, JournalType } from "./enum";

export interface IInitiator {
  type: AuditActorType;
  id?: string | null;
}

// One balanced posting. Append-only.
export interface IJournal {
  // Short, random and public; members see it.
  reference: string;
  type: JournalType;
  memo: string;
  currency: Currency;
  postedAt: Date;
  // "YYYY-MM-DD" in New York (D36).
  effectiveDate: string;
  initiator: { type: AuditActorType; id: string | null };
  idempotencyKey: string;
  // What the key was first used for (D35).
  contentHash: string;
  entryCount: number;
  reversesJournalId?: Types.ObjectId;
  // The transfer it was posted for.
  relatedId?: Types.ObjectId;
  requestId: string | null;
}

// One side of a journal on one account. Append-only.
export interface ILedgerEntry {
  journalId: Types.ObjectId;
  accountId: Types.ObjectId;
  side: EntrySide;
  amountCents: number;
  // The account's version and balance right after this entry.
  accountVersion: number;
  balanceAfterCents: number;
  effectiveDate: string;
  // What the owner of this account sees, when the two sides need different
  // text (D41). Without one they see the journal's memo.
  description?: string;
  createdAt: Date;
}

export type JournalDocument = HydratedDocument<IJournal>;

export interface IPostEntry {
  accountId: string;
  side: EntrySide;
  amountCents: number;
  description?: string;
}

export interface IPostRequest {
  type: JournalType;
  memo: string;
  entries: IPostEntry[];
  initiator: IInitiator;
  idempotencyKey: string;
  currency?: Currency;
  // Today in New York when left out.
  effectiveDate?: string;
  relatedId?: string;
  // Already given to the member, when the money moves later than that (D50).
  reference?: string;
}

export interface IReverseRequest {
  journalId: string;
  initiator: IInitiator;
  idempotencyKey: string;
  memo?: string;
  // Phase 6B (D75): the reversal request it was posted for.
  relatedId?: string;
  // Phase 6B (D75): each entry says "Reversal · " and what the original
  // side said, so each member sees which of their transactions it undoes.
  describe?: boolean;
}

export interface IPostResult {
  journal: JournalDocument;
  // The key was used before for the same posting: nothing moved now.
  replayed: boolean;
}
