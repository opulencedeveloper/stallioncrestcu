import { Types } from "mongoose";
import { SessionSubjectType } from "../session/enum";
import { AlertEmailState, NotificationKind } from "./enum";

// The email of an alert about money, sent by the job runs after the money
// transaction that made the alert (task 1b).
export interface IAlertEmail {
  state: AlertEmailState;
  tries: number;
  // A run that took it for a try holds it until then, by the real time.
  claimedUntil: Date | null;
}

export interface INotification {
  subjectType: SessionSubjectType;
  subjectId: Types.ObjectId;
  kind: NotificationKind;
  title: string;
  body: string;
  readAt: Date | null;
  createdAt: Date;
  // Alerts about money only. Security alerts are emailed right away.
  email?: IAlertEmail;
}

// Alerts about money: written in the money transaction, emailed by the jobs.
export type TransferAlertKind =
  | NotificationKind.TransferReturned
  | NotificationKind.TransferFailed
  | NotificationKind.BillPaymentReturned
  | NotificationKind.BillPaymentFailed
  | NotificationKind.ScheduleSkipped;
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
