import { HydratedDocument, Types } from "mongoose";
import { CardStatus } from "./enum";

// A virtual debit card (D56). There is no full number in any form: only the
// last 4, random.
export interface ICard {
  publicId: string;
  memberId: Types.ObjectId;
  accountId: Types.ObjectId;
  last4: string;
  expMonth: number;
  expYear: number;
  nameOnCard: string;
  status: CardStatus;
  // True while active or frozen; removed when lost. One per checking
  // account (a unique index).
  current?: true;
  // argon2id, select: false. Never leaves the server.
  pinHash?: string | null;
  pinSetAt: Date | null;
  replacesCardId: Types.ObjectId | null;
  replacedById: Types.ObjectId | null;
  lostAt: Date | null;
  revision: number;
  createdAt: Date;
}

export type CardDocument = HydratedDocument<ICard>;

// What a member sees of a card: never more than the last 4.
export interface ICardDto {
  id: string;
  last4: string;
  maskedNumber: string;
  expMonth: number;
  expYear: number;
  nameOnCard: string;
  status: CardStatus;
  hasPin: boolean;
  lostOn: string | null;
  // The checking account it belongs to (public id).
  accountId: string;
  accountMaskedNumber: string;
}

export interface ICardListDto {
  current: ICardDto | null;
  lost: ICardDto[];
  // Two-step sign-in on: setting a PIN asks for the code too.
  needsCode: boolean;
}

export interface IPinBody {
  password: string;
  code?: string;
  pin: string;
  pinAgain: string;
}

export interface ICardChange {
  card: ICardDto;
  // False when it already was so (a second press, or one at the same time).
  changed: boolean;
  replacement?: ICardDto | null;
}
