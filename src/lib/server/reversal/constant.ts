import { JournalType } from "../ledger/enum";

// What staff can reverse: a whole journal of a kind a member made, or a
// fee (D75).
// From Phase 7C, cash at the counter too (D109), by someone other than the
// staff member who asked for it.
export const REVERSIBLE_TYPES: readonly JournalType[] = [JournalType.InternalTransfer, JournalType.P2pTransfer, JournalType.Fee, JournalType.CashDeposit, JournalType.CashWithdrawal];

// Why every other kind can't be, in words for staff (D75).
export const NOT_REVERSIBLE: Record<string, string> = {
  [JournalType.OpeningDeposit]: "Opening deposits are the starting funds of a membership and can't be reversed.",
  [JournalType.AchOut]: "Transfers with other banks have their own return flow and can't be reversed.",
  [JournalType.AchIn]: "Transfers with other banks have their own return flow and can't be reversed.",
  [JournalType.AchSettlement]: "Transfers with other banks have their own return flow and can't be reversed.",
  [JournalType.AchReturn]: "Transfers with other banks have their own return flow and can't be reversed.",
  [JournalType.Billpay]: "Bill payments have their own return flow and can't be reversed.",
  [JournalType.BillpaySettlement]: "Bill payments have their own return flow and can't be reversed.",
  [JournalType.BillpayReturn]: "Bill payments have their own return flow and can't be reversed.",
  [JournalType.CheckDeposit]: "Check deposits can't be reversed: there are no returned checks.",
  [JournalType.CheckCollection]: "Check deposits can't be reversed: there are no returned checks.",
  [JournalType.Interest]: "Interest can't be reversed: its records and the day close would no longer match.",
  [JournalType.CertificateOpen]: "Certificate postings can't be reversed: the certificate's records would no longer match.",
  [JournalType.CertificatePenalty]: "Certificate postings can't be reversed: the certificate's records would no longer match.",
  [JournalType.CertificatePayout]: "Certificate postings can't be reversed: the certificate's records would no longer match.",
  [JournalType.OverdraftProtection]: "Overdraft protection belongs to the transfer that needed it; reversing that transfer leaves it in place.",
  [JournalType.Reversal]: "A reversal can't itself be reversed.",
  [JournalType.DisputeCredit]: "Dispute postings can't be reversed; the dispute decides them.",
  [JournalType.DisputeResolution]: "Dispute postings can't be reversed; the dispute decides them.",
  [JournalType.DisputeReversal]: "Dispute postings can't be reversed; the dispute decides them.",
  [JournalType.PastActivity]: "Past activity can't be reversed: later entries were added after it, in date order.",
};
