import { ReactNode } from "react";
import { Account } from "@/types/account";
import { TransferKind, TransferStep } from "@/utils/enum";

// Mirrors ITransferDto in src/lib/server/transfer/interface.ts.
export interface Transfer {
  reference: string;
  kind: TransferKind;
  status: string;
  amountCents: number;
  overdraftCents: number;
  effectiveDate: string;
  from: Pick<Account, "id" | "type" | "maskedNumber">;
  to: Pick<Account, "id" | "type" | "maskedNumber"> | null;
  recipientName: string | null;
  note: string | null;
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
  kind: TransferKind | null;
  step: TransferStep;
}

// The form as it is typed: text, with the amount in dollars.
export interface TransferForm {
  fromId: string;
  toId: string;
  recipient: string;
  amount: string;
  note: string;
}

export type TransferErrors = Partial<Record<keyof TransferForm, string>>;

// What the review step shows and the server is asked to do. The key is made
// once for these details (D39).
export interface TransferRequest {
  kind: TransferKind;
  // The details this key belongs to: the same ones keep it.
  details: string;
  key: string;
  body: Record<string, unknown>;
  from: Account;
  to: Account | null;
  recipient: Recipient | null;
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
  kind: TransferKind;
  accounts: Account[];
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

export interface TransferDoneProps extends TransferStepProps {
  transfer: Transfer;
  reviewedOverdraftCents: number;
}

export interface OverdraftProtectionProps {
  accountId: string;
  isOn: boolean;
}
