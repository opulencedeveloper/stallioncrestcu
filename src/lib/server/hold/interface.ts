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
  // "YYYY-MM-DD" in New York, when the day is known from the start.
  releaseOn: string | null;
  // The transfer it belongs to: only that transfer's steps end it.
  relatedId: Types.ObjectId | null;
  endedBy: { type: string; id: string | null } | null;
  endedAt: Date | null;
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
  releaseOn?: string;
  relatedId?: string;
}
