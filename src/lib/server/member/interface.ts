import { HydratedDocument } from "mongoose";
import { IMfa } from "../mfa/interface";
import { Types } from "mongoose";
import { MemberLockReason, MemberStatus } from "./enum";

// Fake data only (PROJECT_SPEC.md safeguards): the sign-up page asks
// for made-up details, and there is no SSN field at all (D1).
export interface IMemberAddress {
  line1: string;
  city: string;
  state: string;
  zip: string;
}

export interface IEmailVerification {
  codeHash: string;
  expiresAt: Date;
  sentAt: Date;
  attempts: number;
}

export interface IPasswordReset {
  codeHash: string;
  expiresAt: Date;
  sentAt: Date;
  attempts: number;
}

export interface IMember {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  demoId: string;
  // "YYYY-MM-DD", made up.
  dateOfBirth: string;
  address: IMemberAddress;
  // "XXX-555-01XX", a fictional number.
  phone: string;
  status: MemberStatus;
  emailVerifiedAt?: Date | null;
  emailVerification?: IEmailVerification | null;
  existingNoticeAt?: Date | null;
  passwordReset?: IPasswordReset | null;
  mfa: IMfa;
  securityVersion: number;
  termsAcceptedAt: Date;
  lastSignInAt?: Date | null;
  publicId?: string;
  lockedByStaff?: IStaffLock | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IStaffLock {
  at: Date;
  by: Types.ObjectId;
  reason: MemberLockReason;
  note: string | null;
}

export type MemberDocument = HydratedDocument<IMember>;

export interface INewMember {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  address: IMemberAddress;
  phone: string;
  emailVerification: IEmailVerification;
}

// What the API sends about the signed-in member.
export interface IMemberProfileDto {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  memberNumber: string;
  memberSince: string;
}
