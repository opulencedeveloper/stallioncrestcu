import { HydratedDocument, Types } from "mongoose";
import { IInitiator } from "../ledger/interface";
import { HoldReason, HoldStatus } from "./enum";

export interface IHold {
  accountId: Types.ObjectId;
  amountCents: number;
  reason: HoldReason;
  status: HoldStatus;
  note: string | null;
  placedBy: { type: string; id: string | null };
  releasedBy: { type: string; id: string | null } | null;
  releasedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type HoldDocument = HydratedDocument<IHold>;

export interface IPlaceHoldRequest {
  accountId: string;
  amountCents: number;
  reason: HoldReason;
  placedBy: IInitiator;
  note?: string;
}
