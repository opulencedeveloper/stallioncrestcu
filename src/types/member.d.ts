import { Citizenship, Eligibility, EmploymentStatus } from "@/utils/enum";

// Mirrors IMemberProfileDto in src/lib/server/member/interface.ts.
export interface MemberProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  memberNumber: string;
  memberSince: string;
  // Home then asks for the rest (D98).
  needsDetails: boolean;
}

// Mirrors IMemberDetailsDto and IIdentityDto: the last 4 of the number only.
export interface MemberDetails {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address: Address;
  identity: MemberIdentity | null;
}

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  zip: string;
}

export interface MemberIdentity {
  ssnLast4: string;
  citizenship: Citizenship;
  employmentStatus: EmploymentStatus;
  occupation: string | null;
  eligibility: Eligibility;
}

// What the sign-up and "Finish your details" both ask, as typed.
export interface IdentityValues {
  ssn: string;
  citizenship: Citizenship | "";
  employmentStatus: EmploymentStatus | "";
  occupation: string;
  eligibility: Eligibility | "";
  acceptTerms: boolean;
  acceptElectronicDocuments: boolean;
}

export type IdentityErrors = Partial<Record<keyof IdentityValues, string>>;

export interface IdentityFieldsProps {
  // Before each field's id: "sign-up" or "details".
  idPrefix: string;
  values: IdentityValues;
  errors: IdentityErrors;
  onChange: (change: Partial<IdentityValues>) => void;
}

export interface SsnFieldProps {
  id: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}

export interface ChoiceFieldProps {
  id: string;
  label: string;
  value: string;
  options: Record<string, string>;
  error?: string;
  onChange: (value: string) => void;
}

export interface DetailRow {
  label: string;
  value: React.ReactNode;
  testId?: string;
}

export interface MemberState {
  profile: MemberProfile | null;
  error: string | null;
}

// The whole application as typed, held in memory only (D95).
export interface SignUpValues extends IdentityValues {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  email: string;
  phone: string;
  "address.line1": string;
  "address.line2": string;
  "address.city": string;
  "address.state": string;
  "address.zip": string;
  password: string;
}

export type SignUpErrors = Partial<Record<keyof SignUpValues, string>>;

export interface SignUpStepProps {
  values: SignUpValues;
  errors: SignUpErrors;
  onChange: (change: Partial<SignUpValues>) => void;
}

export interface SignUpReviewProps extends SignUpStepProps {
  // Opens one of the earlier steps.
  onEdit: (step: number) => void;
}

export interface FinishDetailsFormProps {
  onSaved: (details: MemberDetails) => void;
}
