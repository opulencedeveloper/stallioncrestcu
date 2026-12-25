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

// An account at another bank: typed by the member (owner, 2026-12-25), or
// at one of the invented banks when it was linked before (D100).
export interface ILinkedAccount {
  // The only id outside the server.
  publicId: string;
  memberId: Types.ObjectId;
  // The bank's name as the member typed it. Missing on accounts linked
  // before: their bank is the invented one of bankId.
  bankName?: string;
  bankId?: string | null;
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

// Checked: plain text for the bank's name, 9 digits, 4 to 17 digits.
export interface ILinkBody {
  bankName: string;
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
