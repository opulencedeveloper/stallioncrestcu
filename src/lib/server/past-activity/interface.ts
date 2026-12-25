import { AccountStatus, AccountType } from "../account/enum";
import { PastActivityDirection } from "./enum";

export interface IPastActivityInput {
  // The account's public id.
  accountId: string;
  direction: PastActivityDirection;
  amountCents: number;
  // "YYYY-MM-DD", New York.
  date: string;
  // What the member sees on the line.
  description: string;
}

export interface IFinishPastActivityInput {
  accountId: string;
}

export interface IPastActivityAccountDto {
  id: string;
  type: AccountType;
  maskedNumber: string;
  status: AccountStatus;
  balanceCents: number;
  availableCents: number;
  openedOn: string;
  // The first date an entry can have now, or null when none can be added.
  earliestDate: string | null;
  // The jobs leave the account alone until the Manager finishes.
  buildingHistory: boolean;
}

export interface IPastActivityFormDto {
  member: { firstName: string; lastName: string };
  today: string;
  maxAmountCents: number;
  maxDescriptionLength: number;
  accounts: IPastActivityAccountDto[];
}

export interface IPastActivityEntryDto {
  reference: string;
  date: string;
  direction: PastActivityDirection;
  amountCents: number;
  description: string;
}
