export enum AccountKind {
  Member = "member",
  Internal = "internal",
}

export enum AccountType {
  Checking = "checking",
  Savings = "savings",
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
