import { HydratedDocument, Types } from "mongoose";
import { ReturnCode } from "../external-transfer/enum";
import { BillerCategory } from "./enum";

export interface IBillerAccount {
  // The last four digits: unique within its biller.
  id: string;
  maskedNumber: string;
  // How every payment there ends. Nothing: delivered.
  result?: ReturnCode;
}

export interface IBiller {
  id: string;
  name: string;
  category: BillerCategory;
  accounts: IBillerAccount[];
}

// Which invented account a member pays (D52). No name, address or number
// is ever typed.
export interface IPayee {
  // The only id outside the server.
  publicId: string;
  memberId: Types.ObjectId;
  billerId: string;
  sampleId: string;
  nickname: string | null;
  // 1 to 25, each once per member: holds the limit under parallel requests.
  slot: number;
  // Raised by every payment and schedule, so removing it and using it at
  // the same time can't both work.
  uses: number;
  createdAt: Date;
}

export type PayeeDocument = HydratedDocument<IPayee>;

export interface IAddPayeeBody {
  billerId: string;
  accountId: string;
  nickname?: string;
}

export interface IPayeeDto {
  id: string;
  billerName: string;
  category: BillerCategory;
  maskedNumber: string;
  nickname: string | null;
}

export interface IBillerDto {
  id: string;
  name: string;
  category: BillerCategory;
  accounts: { id: string; maskedNumber: string; isAdded: boolean }[];
}

// What a refused removal names (D52).
export interface IPayeeInUse {
  reference?: string;
  scheduleId?: string;
}

// The payee a payment is about, as the payment keeps it.
export interface IPayeeUse {
  id: Types.ObjectId;
  biller: IBiller;
  account: IBillerAccount;
  nickname: string | null;
}

