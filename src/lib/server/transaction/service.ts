import mongoose, { PipelineStage, Types } from "mongoose";
import config from "../config";
import { Dispute } from "../dispute/entity";
import { Journal, LedgerEntry } from "../ledger/entity";
import { REVERSIBLE_TYPES } from "../reversal/constant";
import { ReversalRequest } from "../reversal/entity";
import { Transfer } from "../transfer/entity";
import { TransferStatus } from "../transfer/enum";
import { calendarDate } from "../utils/calendar-date";
import { AccountDocument } from "../account/interface";
import { EntrySide, JournalType } from "../ledger/enum";
import { IJournal, ILedgerEntry } from "../ledger/interface";
import { HistoryView, TransactionDirection } from "./enum";
import { ITransactionDto, ITransactionFilters } from "./interface";

type Row = ILedgerEntry & { journal: IJournal };
interface RowOptions {
  beforeVersion?: number;
  limit?: number;
  oldestFirst?: boolean;
}

// Kept here, not imported from the dispute service, which imports this
// module's neighbours (D76: p2p sent, ach_out, billpay, fee).
const DISPUTABLE: readonly JournalType[] = [JournalType.P2pTransfer, JournalType.AchOut, JournalType.Billpay, JournalType.Fee];
const STEPPED_TYPES: readonly JournalType[] = [JournalType.AchOut, JournalType.Billpay];
const REVERSIBLE: readonly JournalType[] = REVERSIBLE_TYPES;

// Member accounts grow with credits, so an entry's side is its direction.
const SIDE_OF: Record<TransactionDirection, EntrySide> = {
  [TransactionDirection.Credit]: EntrySide.Credit,
  [TransactionDirection.Debit]: EntrySide.Debit,
};

// An account's entries with their journals. The order and the cursor are
// the account version: it never repeats or changes, and new entries only
// come before the first page, so paging can't skip or repeat a row.
class TransactionService {
  public async find(account: AccountDocument, filters: ITransactionFilters, { beforeVersion, limit, oldestFirst }: RowOptions = {}) {
    const rows = await LedgerEntry.aggregate<Row>([
      ...this.matching(account._id, filters, beforeVersion),
      { $sort: { accountVersion: oldestFirst ? 1 : -1 } },
      ...this.withJournal(filters),
      ...(limit ? [{ $limit: limit }] : []),
    ]);
    return rows.map((row) => ({ version: row.accountVersion, dto: this.toDto(row), row }));
  }

  // What a history page shows next to its rows (D75, D76): reversed or a
  // reversal, disputed, and what can be done. Read in a few queries for the
  // whole page.
  public async marks(rows: { row: Row & { _id?: Types.ObjectId } }[], view: HistoryView): Promise<Partial<ITransactionDto>[]> {
    const journalIds = rows.map(({ row }) => row.journalId);
    const originals = rows.map(({ row }) => row.journal.reversesJournalId).filter(Boolean) as Types.ObjectId[];
    const [reversals, reversed, disputes, requests] = await Promise.all([
      Journal.find({ reversesJournalId: mongoose.trusted({ $in: journalIds }) }, { reference: 1, reversesJournalId: 1 }).lean(),
      Journal.find({ _id: mongoose.trusted({ $in: originals }) }, { reference: 1 }).lean(),
      Dispute.find({ journalId: mongoose.trusted({ $in: journalIds }), counts: true }, { entryId: 1, journalId: 1, publicId: 1, status: 1 }).lean(),
      view === HistoryView.Staff ? ReversalRequest.find({ journalId: mongoose.trusted({ $in: journalIds }), active: true }, { journalId: 1 }).lean() : Promise.resolve([]),
    ]);
    const reversedBy = new Map(reversals.map((journal) => [String(journal.reversesJournalId), journal.reference]));
    const references = new Map(reversed.map((journal) => [String(journal._id), journal.reference]));
    const byEntry = new Map(disputes.map((dispute) => [String(dispute.entryId), { id: dispute.publicId, status: dispute.status }]));
    const disputedJournals = new Set(disputes.map((dispute) => String(dispute.journalId)));
    const pending = new Set(requests.map((request) => String(request.journalId)));
    const finished = view === HistoryView.Member ? await this.finishedTransfers(rows.map(({ row }) => row)) : new Set<string>();
    const oldest = calendarDate.addDays(calendarDate.today(), -config.disputes.windowDays);
    return rows.map(({ row }) => {
      const journalId = String(row.journalId);
      const by = reversedBy.get(journalId) ?? null;
      const dispute = row._id ? (byEntry.get(String(row._id)) ?? null) : null;
      const marks: Partial<ITransactionDto> = {
        reversedBy: by,
        reverses: row.journal.reversesJournalId ? (references.get(String(row.journal.reversesJournalId)) ?? null) : null,
        dispute,
      };
      if (view === HistoryView.Member) {
        const stepped = STEPPED_TYPES.includes(row.journal.type);
        marks.disputable =
          row.side === EntrySide.Debit && DISPUTABLE.includes(row.journal.type) && !by && !dispute && row.effectiveDate >= oldest && (!stepped || finished.has(String(row.journal.relatedId)));
      } else {
        marks.reversible = REVERSIBLE.includes(row.journal.type) && !by && !disputedJournals.has(journalId) && !pending.has(journalId);
      }
      return marks;
    });
  }

  // Bill payments and transfers to other banks with no step left to come.
  private async finishedTransfers(rows: Row[]) {
    const ids = rows.filter((row) => STEPPED_TYPES.includes(row.journal.type) && row.journal.relatedId).map((row) => row.journal.relatedId!);
    if (!ids.length) return new Set<string>();
    const done = await Transfer.find({ _id: mongoose.trusted({ $in: ids }), status: TransferStatus.Posted, completedAt: mongoose.trusted({ $ne: null }) }, { _id: 1 }).lean();
    return new Set(done.map(({ _id }) => String(_id)));
  }

  public async count(account: AccountDocument, filters: ITransactionFilters): Promise<number> {
    const [result] = await LedgerEntry.aggregate<{ count: number }>([
      ...this.matching(account._id, filters),
      ...(filters.search || filters.type ? this.withJournal(filters) : []),
      { $count: "count" },
    ]);
    return result?.count ?? 0;
  }

  public async types(account: AccountDocument): Promise<JournalType[]> {
    const rows = await LedgerEntry.aggregate<{ _id: JournalType }>([
      ...this.matching(account._id, {}),
      ...this.withJournal({}),
      { $group: { _id: "$journal.type" } },
      { $sort: { _id: 1 } },
    ]);
    return rows.map((row) => row._id);
  }

  private matching(accountId: Types.ObjectId, filters: ITransactionFilters, beforeVersion?: number): PipelineStage.Match[] {
    const range = <T>(min?: T, max?: T) => ({ ...(min !== undefined && { $gte: min }), ...(max !== undefined && { $lte: max }) });
    const { direction, from, to, minCents, maxCents } = filters;
    return [
      {
        $match: {
          accountId,
          ...(beforeVersion !== undefined && { accountVersion: { $lt: beforeVersion } }),
          ...(direction && { side: SIDE_OF[direction] }),
          ...((from ?? to) !== undefined && { effectiveDate: range(from, to) }),
          ...((minCents ?? maxCents) !== undefined && { amountCents: range(minCents, maxCents) }),
        },
      },
    ];
  }

  private withJournal({ search, type }: ITransactionFilters): (PipelineStage.Lookup | PipelineStage.Unwind | PipelineStage.Match)[] {
    const text = search && { $regex: search.replace(/[\\^$.*+?()[\]{}|\-/]/g, "\\$&"), $options: "i" };
    return [
      { $lookup: { from: "journals", localField: "journalId", foreignField: "_id", as: "journal" } },
      { $unwind: "$journal" },
      ...(type ? [{ $match: { "journal.type": type } }] : []),
      // What this account shows, never the other side's text. A missing
      // description matches null, so the memo counts only then (D41).
      ...(text ? [{ $match: { $or: [{ description: text }, { description: null, "journal.memo": text }, { "journal.reference": text }] } }] : []),
    ];
  }

  private toDto({ journal, side, amountCents, balanceAfterCents, effectiveDate, description }: Row): ITransactionDto {
    return {
      reference: journal.reference,
      type: journal.type,
      memo: description ?? journal.memo,
      direction: side === EntrySide.Credit ? TransactionDirection.Credit : TransactionDirection.Debit,
      amountCents,
      balanceAfterCents,
      effectiveDate,
      postedAt: journal.postedAt.toISOString(),
    };
  }
}

export const transactionService = new TransactionService();
