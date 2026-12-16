import { HydratedDocument, Types } from "mongoose";
import { ReturnCode } from "../external-transfer/enum";

export interface ISampleAccount {
  id: string;
  name: string;
  maskedNumber: string;
  // How the invented bank answers money sent there, and money taken from
  // there. Nothing here means it works.
  send?: ReturnCode;
  bring?: ReturnCode;
}

export interface ISampleBank {
  id: string;
  name: string;
  accounts: ISampleAccount[];
}

// Which invented account a member linked (D51). No number anywhere.
export interface ILinkedAccount {
  // The only id outside the server.
  publicId: string;
  memberId: Types.ObjectId;
  bankId: string;
  sampleId: string;
  nickname: string | null;
  // 1 to 10, each once per member: holds the limit under parallel requests.
  slot: number;
  // Raised by every transfer, so removing it and using it at the same time
  // can't both work.
  uses: number;
  createdAt: Date;
}

export type LinkedAccountDocument = HydratedDocument<ILinkedAccount>;

export interface ILinkBody {
  bankId: string;
  accountId: string;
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

export interface ISampleBankDto {
  id: string;
  name: string;
  accounts: { id: string; name: string; maskedNumber: string; isLinked: boolean }[];
}
