// Which kind of interest posting a record is (D57, D62).
export enum InterestPostingKind {
  // One per account and finished month.
  Monthly = "monthly",
  // A certificate that closes: everything not paid yet (D62).
  Final = "final",
}
