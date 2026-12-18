export interface IBillPaymentBody {
  // The member's checking account and payee, by their public ids.
  accountId: string;
  payeeId: string;
  amountCents: number;
}
