import { HydratedDocument } from "mongoose";
import { IMfa } from "../mfa/interface";
import { Types } from "mongoose";
import { Citizenship, Eligibility, EmploymentStatus, MemberLockReason, MemberStatus } from "./enum";

// Never a real person's identity number (PROJECT_SPEC.md safeguards): the
// number kept here passed src/utils/ssn.ts (D93).
export interface IMemberAddress {
  line1: string;
  // Apartment or suite.
  line2?: string;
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

// `sealed` and `hash` never leave the database queries that ask for them;
// no hash for the specimen numbers, which many members may hold (D94, D96).
export interface IMemberSsn {
  sealed: string;
  last4: string;
  hash?: string;
}

// As typed in the application or in "Finish your details", checked.
export interface IIdentityDetails {
  // 9 digits.
  ssn: string;
  citizenship: Citizenship;
  employmentStatus: EmploymentStatus;
  occupation?: string;
  eligibility: Eligibility;
  acceptTerms: boolean;
  acceptElectronicDocuments: boolean;
}

export interface IMember {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  demoId: string;
  // "YYYY-MM-DD".
  dateOfBirth: string;
  address: IMemberAddress;
  // "XXX-555-01XX", a fictional number.
  phone: string;
  // All missing on a member from before Phase 7B until they finish their
  // details (D98).
  ssn?: IMemberSsn;
  citizenship?: Citizenship;
  employmentStatus?: EmploymentStatus;
  occupation?: string;
  eligibility?: Eligibility;
  electronicConsentAt?: Date;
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
  identity?: IIdentityDetails;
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
  // Home then asks for the rest (D98).
  needsDetails: boolean;
}

// GET /api/v1/members/me/details (D99): the last 4 only. The second part
// is null until it is known.
export interface IMemberDetailsDto {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: IMemberAddress;
  identity: IIdentityDto | null;
}

export interface IIdentityDto {
  ssnLast4: string;
  citizenship: Citizenship;
  employmentStatus: EmploymentStatus;
  occupation: string | null;
  eligibility: Eligibility;
}
