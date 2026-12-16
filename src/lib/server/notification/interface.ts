import { Types } from "mongoose";
import { SessionSubjectType } from "../session/enum";
import { NotificationKind } from "./enum";

export interface INotification {
  subjectType: SessionSubjectType;
  subjectId: Types.ObjectId;
  kind: NotificationKind;
  title: string;
  body: string;
  readAt: Date | null;
  createdAt: Date;
}

export type TransferAlertKind = NotificationKind.TransferReturned | NotificationKind.TransferFailed;
export type SecurityAlertKind = Exclude<NotificationKind, TransferAlertKind>;

// What an alert may mention: a browser label and a network prefix, never a
// full IP address, a code or a token.
export interface AlertDetails {
  deviceLabel: string;
  ipPrefix: string;
  recoveryCodesLeft?: number;
}

export interface INotificationDto {
  id: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}
