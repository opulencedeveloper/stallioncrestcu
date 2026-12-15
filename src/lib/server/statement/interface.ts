import { IAccountDto } from "../account/interface";
import { ITransactionDto } from "../transaction/interface";

// One finished calendar month in New York (ACC-006).
export interface IStatementSummaryDto {
  // "YYYY-MM"
  period: string;
  startDate: string;
  endDate: string;
  openingBalanceCents: number;
  creditsCents: number;
  debitsCents: number;
  closingBalanceCents: number;
}

export interface IStatementDto extends IStatementSummaryDto {
  account: Pick<IAccountDto, "id" | "type" | "maskedNumber">;
  memberName: string;
  // Oldest first, as on paper.
  transactions: ITransactionDto[];
}
