import { HydratedDocument, Types } from "mongoose";
import { ReturnCode } from "../external-transfer/enum";
import { LinkedAccountType } from "./enum";

// How the invented bank answers money sent there, and money taken from
// there. Nothing here means it works.
export interface ILinkedAnswer {
  send?: ReturnCode;
  bring?: ReturnCode;
}

export interface ILinkedNumber {
  sealed: string;
  last4: string;
  hash: string;
}

// An account at one of the invented banks (D100).
export interface ILinkedAccount {
  // The only id outside the server.
  publicId: string;
  memberId: Types.ObjectId;
  bankId: string;
  type: LinkedAccountType;
  number: ILinkedNumber;
  nickname: string | null;
  // 1 to 10, each once per member: holds the limit under parallel requests.
  slot: number;
  // Raised by every transfer, so removing it and using it at the same time
  // can't both work.
  uses: number;
  createdAt: Date;
}

export type LinkedAccountDocument = HydratedDocument<ILinkedAccount>;

// Checked: a bank in the list, and a number of the shape these banks have.
export interface ILinkBody {
  routingNumber: string;
  type: LinkedAccountType;
  accountNumber: string;
  nickname?: string;
}

export interface INicknameBody {
  // "" takes the nickname away.
  nickname: string;
}

export interface ILinkedAccountDto {
  id: string;
  bankName: string;
  accountName: string;
  maskedNumber: string;
  nickname: string | null;
}

export interface ILinkBankDto {
  id: string;
  name: string;
  routingNumber: string;
}
