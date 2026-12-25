import { NextResponse } from "next/server";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import config from "../config";
import { JournalType } from "../ledger/enum";
import { utils } from "../utils";
import { calendarDate } from "../utils/calendar-date";
import { csv } from "../utils/csv";
import { MessageResponse } from "../utils/enum";
import { HistoryView, TransactionDirection } from "./enum";
import { ITransactionDto, ITransactionFilters, ITransactionPageDto, ITransactionQuery } from "./interface";
import { transactionService } from "./service";

const CSV_COLUMNS = ["Date", "Description", "Type", "Reference", "Credit or debit", "Amount", "Balance"];
// The same words as transactionTypeName in src/resources/accounts.ts (a test
// compares them).
const TYPE_LABELS: Record<JournalType, string | Record<TransactionDirection, string>> = {
  [JournalType.OpeningDeposit]: "Opening deposit",
  [JournalType.InternalTransfer]: "Transfer",
  [JournalType.P2pTransfer]: { [TransactionDirection.Debit]: "Transfer to a member", [TransactionDirection.Credit]: "Transfer from a member" },
  [JournalType.OverdraftProtection]: "Overdraft protection",
  [JournalType.Reversal]: "Reversal",
  [JournalType.AchOut]: "Transfer to another bank",
  [JournalType.AchIn]: "Transfer from another bank",
  // Only between the credit union's own accounts: no member has one.
  [JournalType.AchSettlement]: "Settlement",
  [JournalType.AchReturn]: "Returned transfer",
  [JournalType.Billpay]: "Bill payment",
  // Only between the credit union's own accounts: no member has one.
  [JournalType.BillpaySettlement]: "Settlement",
  [JournalType.BillpayReturn]: "Returned bill payment",
  // Phase 5A (D57, D58).
  [JournalType.Interest]: "Interest",
  [JournalType.Fee]: "Monthly service fee",
  // Phase 5B (D60-D65).
  [JournalType.CertificateOpen]: "Certificate opened",
  [JournalType.CertificatePenalty]: "Early withdrawal penalty",
  [JournalType.CertificatePayout]: "Certificate paid out",
  [JournalType.CheckDeposit]: "Mobile check deposit",
  // Only between the credit union's own accounts: no member has one.
  [JournalType.CheckCollection]: "Check collected",
  // Phase 6B (D77).
  [JournalType.DisputeCredit]: "Provisional credit",
  [JournalType.DisputeResolution]: "Dispute credit",
  [JournalType.DisputeReversal]: "Provisional credit taken back",
  // Phase 7C (D109).
  [JournalType.CashDeposit]: "Cash deposit",
  [JournalType.CashWithdrawal]: "Cash withdrawal",
  // Owner, 2026-12-25: past activity a Manager added.
  [JournalType.PastActivity]: { [TransactionDirection.Debit]: "Debit", [TransactionDirection.Credit]: "Credit" },
};

class TransactionController {
  public async list(memberId: string, accountId: string, query: ITransactionQuery) {
    const account = await accountService.findForMember(memberId, accountId);
    if (!account) return utils.notFound();
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "Transactions found.", data: await this.page(account, query) });
  }

  // One page of an account's history: the member's own and staff's (D68).
  public async page(account: AccountDocument, { cursor, limit, ...filters }: ITransactionQuery, view = HistoryView.Member): Promise<ITransactionPageDto> {
    const [rows, matchCount, types] = await Promise.all([
      transactionService.find(account, filters, { beforeVersion: cursor, limit: limit + 1 }),
      transactionService.count(account, filters),
      transactionService.types(account),
    ]);
    const page = rows.slice(0, limit);
    const marks = await transactionService.marks(page, view);
    const data: ITransactionPageDto = {
      transactions: page.map((row, index) => ({ ...row.dto, ...marks[index] })),
      nextCursor: rows.length > limit ? page[page.length - 1].version : null,
      matchCount,
      exportLimit: config.transactions.maxExportRows,
      types,
    };
    return data;
  }

  // The same rows and order as the page, all of them. Above the limit it is
  // refused: a file that silently stops early would be wrong.
  public async exportCsv(memberId: string, sessionId: string, accountId: string, filters: ITransactionFilters) {
    const account = await accountService.findForMember(memberId, accountId);
    if (!account) return utils.notFound();
    const { maxExportRows } = config.transactions;
    const rows = await transactionService.find(account, filters, { limit: maxExportRows + 1 });
    if (rows.length > maxExportRows) {
      return utils.customResponse({
        status: 422,
        message: MessageResponse.Error,
        description: `An export holds up to ${maxExportRows.toLocaleString("en-US")} transactions and this one has more. Choose a shorter date range.`,
        data: null,
      });
    }
    await auditService.record({
      actor: { type: AuditActorType.Member, id: memberId },
      action: AuditAction.TransactionsExported,
      outcome: AuditOutcome.Success,
      target: { type: AuditTargetType.Account, id: account.id },
      sessionId,
      details: { rows: rows.length },
    });
    return new NextResponse(csv.file([CSV_COLUMNS, ...rows.map((row) => this.toCells(row.dto))]), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${this.fileName(account, filters)}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  private toCells(row: ITransactionDto) {
    const isDebit = row.direction === TransactionDirection.Debit;
    return [
      row.effectiveDate,
      csv.text(row.memo),
      csv.text(this.typeLabel(row)),
      csv.text(row.reference),
      isDebit ? "Debit" : "Credit",
      csv.amount(isDebit ? -row.amountCents : row.amountCents),
      csv.amount(row.balanceAfterCents),
    ];
  }

  public typeLabel({ type, direction }: Pick<ITransactionDto, "type" | "direction">) {
    const label = TYPE_LABELS[type];
    return typeof label === "string" ? label : label[direction];
  }

  // The masked number ("xxxx1234", as bullets aren't safe in every file
  // system) and the dates, nothing else.
  private fileName(account: AccountDocument, { from, to }: ITransactionFilters) {
    return `account-xxxx${accountService.lastFour(account)}_${from ?? account.openedOn}_to_${to ?? calendarDate.today()}.csv`;
  }
}

export const transactionController = new TransactionController();
