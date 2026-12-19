import { Types } from "mongoose";
import { SessionSubjectType } from "../session/enum";
import { AlertEmailState, NotificationKind, NotificationLinkType } from "./enum";

// The email of an alert, sent after the transaction that made the alert
// (Phase 4B, task 1b; card alerts from Phase 5A).
export interface IAlertEmail {
  state: AlertEmailState;
  tries: number;
  // A run that took it for a try holds it until then, by the real time.
  claimedUntil: Date | null;
}

export interface INotificationLink {
  type: NotificationLinkType;
  // None for the Security page.
  id?: string | null;
}

export interface INotification {
  subjectType: SessionSubjectType;
  subjectId: Types.ObjectId;
  kind: NotificationKind;
  title: string;
  body: string;
  readAt: Date | null;
  createdAt: Date;
  // What it is about (D55). Records from before Phase 5A get theirs from
  // the seed, or have none when it can't be found.
  link?: INotificationLink | null;
  // A notification about money that moved: its journal, written in the
  // same transaction (D55).
  journalId?: Types.ObjectId | null;
  email?: IAlertEmail;
}

// Alerts about money that didn't move as planned: written in the money
// transaction, emailed by the jobs.
export type TransferAlertKind =
  | NotificationKind.TransferReturned
  | NotificationKind.TransferFailed
  | NotificationKind.BillPaymentReturned
  | NotificationKind.BillPaymentFailed
  | NotificationKind.ScheduleSkipped;

// The Security page's own events, emailed at once (Phase 1B).
export type SecurityAlertKind =
  | NotificationKind.NewDevice
  | NotificationKind.SignInLocked
  | NotificationKind.PasswordChanged
  | NotificationKind.MfaEnabled
  | NotificationKind.MfaDisabled
  | NotificationKind.RecoveryCodeUsed
  | NotificationKind.RecoveryCodesReplaced
  | NotificationKind.SessionReuse;

// What an alert may mention: a browser label and a network prefix, never a
// full IP address, a code or a token.
export interface AlertDetails {
  deviceLabel: string;
  ipPrefix: string;
  recoveryCodesLeft?: number;
}

// One notification written inside a transaction (D55).
export interface INotifyInput {
  memberId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: INotificationLink;
  journalId?: string | null;
  // Emailed after the commit (and by the job runs, up to 3 tries).
  withEmail?: boolean;
}

export interface INotificationDto {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
  link: { type: NotificationLinkType; id: string | null } | null;
}

export interface INotificationPageDto {
  notifications: INotificationDto[];
  // Ask for the next page with this; null when there is none.
  nextCursor: string | null;
  unreadCount: number;
}
