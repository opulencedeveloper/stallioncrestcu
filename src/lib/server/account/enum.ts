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
