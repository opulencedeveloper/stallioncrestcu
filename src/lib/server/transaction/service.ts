import { PipelineStage, Types } from "mongoose";
import { AccountDocument } from "../account/interface";
import { LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType } from "../ledger/enum";
import { IJournal, ILedgerEntry } from "../ledger/interface";
import { TransactionDirection } from "./enum";
import { ITransactionDto, ITransactionFilters } from "./interface";

type Row = ILedgerEntry & { journal: IJournal };
interface RowOptions {
  beforeVersion?: number;
  limit?: number;
  oldestFirst?: boolean;
}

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
    return rows.map((row) => ({ version: row.accountVersion, dto: this.toDto(row) }));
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
