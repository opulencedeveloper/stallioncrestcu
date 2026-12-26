import { ReactNode } from "react";
import { Account } from "@/types/account";
import { Payee } from "@/types/payee";
import { Schedule, ScheduleRule, ScheduleTiming } from "@/types/schedule";
import { LinkedAccountType, MoveKind, MoveWhen, ReturnCode, ScheduleEndType, ScheduleFrequency, TransferDelay, TransferFailure, TransferKind, TransferStatus, TransferStep } from "@/utils/enum";

// Mirrors ITransferDto in src/lib/server/transfer/interface.ts.
export interface Transfer {
  reference: string;
  kind: TransferKind;
  status: TransferStatus;
  amountCents: number;
  overdraftCents: number;
  effectiveDate: string;
  // Null when the money comes from another bank.
  from: Pick<Account, "id" | "type" | "maskedNumber"> | null;
  to: Pick<Account, "id" | "type" | "maskedNumber"> | null;
  recipientName: string | null;
  note: string | null;
  // With another bank, and the steps of a bill payment.
  external?: ExternalDetails | null;
  // A bill payment's payee, as it was when the payment was made (D53).
  payee?: PayeeDetails | null;
  // Made by a schedule (D54): which one (null once it can't be found), and
  // the date it was for.
  schedule?: { id: string | null; date: string } | null;
  // Abroad only (owner, 2026-12-25).
  foreign?: ForeignDetails | null;
}

// Mirrors IForeignDetailsDto.
export interface ForeignDetails {
  country: string;
  countryName: string;
  currency: string;
  swift: string;
  // "0.920000": what one US dollar bought.
  rate: string;
  recipientAmountMinor: number;
}

// Mirrors IInternationalOptionsDto.
export interface InternationalOptions {
  countries: { code: string; name: string; currency: string; ibanLength: number | null; rate: string }[];
  perTransferCents: number;
  perDayCents: number;
  leftTodayCents: number;
}

// The form abroad as it is typed, the amount in dollars.
export interface InternationalForm {
  fromId: string;
  country: string;
  bankName: string;
  swift: string;
  recipientName: string;
  iban: string;
  amount: string;
}

export type InternationalErrors = Partial<Record<keyof InternationalForm, string>>;

// Mirrors IPayeeDetailsDto.
export interface PayeeDetails {
  billerName: string;
  category: string;
  maskedNumber: string;
  nickname: string | null;
}

export type ExternalKind = TransferKind.ExternalOut | TransferKind.ExternalIn;
// Everything that goes through the cut-off and business days.
// Abroad too (owner, 2026-12-25).
export type SteppedKind = ExternalKind | TransferKind.BillPay | TransferKind.International;

// Mirrors IExternalDetailsDto. Dates are "YYYY-MM-DD" in New York.
export interface ExternalDetails {
  bankName: string;
  accountName: string;
  maskedNumber: string;
  businessDate: string;
  settlesOn: string;
  returnsOn: string;
  availableOn: string | null;
  delay: TransferDelay | null;
  cutoffAt: string;
  canCancel: boolean;
  onHoldCents: number;
  returnCode: ReturnCode | null;
  failure: TransferFailure | null;
  steps: { status: TransferStatus; date: string }[];
  finishedOn: string | null;
}

// A transfer with another bank.
export type ExternalTransfer = Transfer & { external: ExternalDetails };

// Mirrors ITransferPageDto.
export interface TransferPage {
  transfers: Transfer[];
  nextCursor: string | null;
}

// Mirrors IExternalScheduleDto.
export interface TransferSchedule {
  today: string;
  businessDate: string;
  settlesOn: string;
  returnsOn: string;
  availableOn: string;
  cutoffAt: string;
  delay: TransferDelay | null;
  leftTodayCents: Record<ExternalKind | TransferKind.BillPay, number>;
}

// Mirrors ILinkedAccountDto.
export interface LinkedAccount {
  id: string;
  bankName: string;
  accountName: string;
  maskedNumber: string;
  nickname: string | null;
}

// As typed, in memory only.
export interface LinkValues {
  bankName: string;
  routingNumber: string;
  type: LinkedAccountType | "";
  accountNumber: string;
  accountNumberAgain: string;
  nickname: string;
}

export type LinkErrors = Partial<Record<keyof LinkValues, string>>;

export interface LinkAccountFieldsProps {
  values: LinkValues;
  errors: LinkErrors;
  onChange: (change: Partial<LinkValues>) => void;
}

// Mirrors IRecipientDto.
export interface Recipient {
  name: string;
  confirmation: string;
  // Null once the first 24 hours are over (D47). No end before the first transfer.
  newRecipient: { leftCents: number; endsAt: string | null } | null;
  leftTodayCents: number;
}

// Where the Move money page is. No kind yet on the first step.
export interface TransferView {
  kind: MoveKind | null;
  step: TransferStep;
}

// The form as it is typed: text, with the amount in dollars.
export interface TransferForm {
  fromId: string;
  toId: string;
  // With another bank: which way, and the account there. `fromId` is the
  // account here then, whichever way the money goes.
  direction: ExternalKind;
  linkedId: string;
  recipient: string;
  payeeId: string;
  amount: string;
  note: string;
  // When (D54): "YYYY-MM-DD" dates as the date fields give them.
  when: MoveWhen;
  date: string;
  frequency: ScheduleFrequency;
  // "1" to "28", or LAST_DAY.
  monthDay: string;
  startDate: string;
  endType: ScheduleEndType;
  endCount: string;
  endDate: string;
}

export type TransferErrors = Partial<Record<keyof TransferForm, string>>;

// What the review step shows and the server is asked to do. The key is made
// once for these details (D39).
export interface TransferRequest {
  kind: MoveKind;
  // The details this key belongs to: the same ones keep it.
  details: string;
  key: string;
  body: Record<string, unknown>;
  from: Account;
  to: Account | null;
  recipient: Recipient | null;
  external: { direction: ExternalKind; linked: LinkedAccount; schedule: TransferSchedule } | null;
  // A bill payment's payee, and its dates when it is paid now.
  payment: { payee: Payee; schedule: TransferSchedule | null } | null;
  // Set up as a schedule instead of sent now: its dates, and for another
  // bank or a payee when the first one leaves and arrives.
  repeat: { rule: ScheduleRule; timing: ScheduleTiming | null } | null;
  amountCents: number;
  overdraftCents: number;
  note: string | null;
  // An answer got lost: the money may have moved.
  isUnknown: boolean;
}

// The answer to a refused transfer, next to the API's description.
export interface TransferRefusal {
  reason: string;
  field?: string;
}

export interface TransferStepProps {
  heading: ReactNode;
}

export interface TransferDetailsProps extends TransferStepProps {
  kind: MoveKind;
  accounts: Account[];
  // Only asked for with another bank; null while they load.
  linkedAccounts: LinkedAccount[] | null;
  // Only asked for to pay a bill; null while they load.
  payees: Payee[] | null;
  today: string | null;
  balancesHidden: boolean;
  form: TransferForm;
  errors: TransferErrors;
  isLoading: boolean;
  onChange: (change: Partial<TransferForm>) => void;
  onReview: () => void;
}

export interface TransferReviewProps extends TransferStepProps {
  today: string | null;
  request: TransferRequest;
  isLoading: boolean;
  onSend: () => void;
  onChangeDetails: () => void;
}

export interface ScheduleDoneProps extends TransferStepProps {
  schedule: Schedule;
}

export interface TransferDoneProps extends TransferStepProps {
  transfer: Transfer;
  reviewedOverdraftCents: number;
  // The start the review named, with another bank.
  reviewedBusinessDate: string | null;
}

export interface TransferRowsProps {
  transfers: Transfer[];
  label: string;
}

export interface OverdraftProtectionProps {
  accountId: string;
  isOn: boolean;
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  body: string;
  warning?: string | null;
  error?: string | null;
  keep: string;
  confirm: string;
  isLoading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export interface LinkedAccountRowProps {
  linked: LinkedAccount;
  // With the words to show.
  onChanged: (text: string) => void;
}
