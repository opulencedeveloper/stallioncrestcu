import { HydratedDocument } from "mongoose";
import { IMfa } from "../mfa/interface";
import { StaffRole, StaffStatus } from "./enum";

// Created by the seed only (Q7): there is no staff sign-up and no staff
// password reset page.
export interface IStaff {
  email: string;
  name: string;
  passwordHash: string;
  role: StaffRole;
  status: StaffStatus;
  mfa: IMfa;
  securityVersion: number;
  lastSignInAt: Date | null;
  // For the audit viewer's actor filter (D78): made with the staff record,
  // for older staff by the seed or at their next sign-in.
  publicId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type StaffDocument = HydratedDocument<IStaff>;

export interface INewStaff {
  email: string;
  name: string;
  passwordHash: string;
  role: StaffRole;
}

export interface IStaffSignInInput {
  email: string;
  password: string;
}

export interface IStaffProfileDto {
  name: string;
  role: StaffRole;
  // The top bar shows Check deposits, and asks for the count, only then.
  reviewsCheckDeposits: boolean;
  // What the role holds (design.md §7): the bar, the home page and the
  // member page show only these.
  tools: IStaffToolsDto;
}

export interface IStaffToolsDto {
  members: boolean;
  checkDeposits: boolean;
  holds: boolean;
  lock: boolean;
  revokeSessions: boolean;
  // Phase 6B (D75, D77, D78).
  reversals: boolean;
  approveReversals: boolean;
  disputes: boolean;
  audit: boolean;
  // Phase 7C (D110).
  cash: boolean;
  approveCash: boolean;
  // Owner, 2026-12-25: add past activity to a member's history.
  pastActivity: boolean;
  // Owner, 2026-12-26: delete a member.
  deleteMember: boolean;
}
