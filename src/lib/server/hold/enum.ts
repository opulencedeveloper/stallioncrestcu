// Why money is held. Later phases use these.
export enum HoldReason {
  CheckDeposit = "check_deposit",
  AchPending = "ach_pending",
  Staff = "staff",
  CardPending = "card_pending",
}

export enum HoldStatus {
  Active = "active",
  Released = "released",
}
