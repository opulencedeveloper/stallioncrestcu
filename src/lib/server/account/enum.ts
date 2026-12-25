export enum AccountKind {
  Member = "member",
  Internal = "internal",
}

export enum AccountType {
  Checking = "checking",
  Savings = "savings",
  // A 12-month share certificate (D60). Never part of any other transfer.
  Certificate = "certificate",
  Gl = "gl",
}

// The credit union's own accounts (architecture.md §3). Later phases add
// the ones they need.
export enum GlCode {
  // Where simulated opening deposits come from. Members never see it.
  DemoFunding = "DEMO_FUNDING",
  // Transfers with other banks between their cut-off and their settlement.
  AchClearing = "ACH_CLEARING",
  // Everything outside the credit union. Simulated: no money ever leaves.
  ExternalSettlement = "EXTERNAL_SETTLEMENT_SIM",
  // Bill payments between their cut-off and their delivery (D53).
  BillpayClearing = "BILLPAY_CLEARING",
  // Savings interest paid to members (D57) and monthly fees (D58).
  InterestExpense = "INTEREST_EXPENSE",
  FeeIncome = "FEE_INCOME",
  // Approved check deposits until they are collected (D65).
  CheckClearing = "CHECK_CLEARING",
  // Phase 6B (D81): provisional credits of disputes still open, and what
  // the credit union paid or wrote off for disputes.
  DisputeProvisional = "DISPUTE_PROVISIONAL",
  DisputeLoss = "DISPUTE_LOSS",
  // Phase 7C (D105): the cash tellers and Managers took in or paid out at
  // the counter. Debit-normal; it may go below zero.
  TellerCash = "TELLER_CASH",
  // Past activity a Manager adds to a member's history (owner,
  // 2026-12-25): the other side of each entry. Debit-normal; it may go
  // below zero. The only account whose entries may come in any date order.
  PastActivity = "PAST_ACTIVITY_SIM",
}

export enum NormalSide {
  Debit = "debit",
  Credit = "credit",
}

export enum AccountStatus {
  Open = "open",
  Frozen = "frozen",
  Closed = "closed",
}

// What happens when a certificate's term ends (D61).
export enum CertificateAction {
  Renew = "renew",
  Move = "move",
}

// How a term ended (D61, D62).
export enum CertificateTermResult {
  Renewed = "renewed",
  PaidOut = "paid_out",
  ClosedEarly = "closed_early",
  ClosedInGrace = "closed_in_grace",
}
