// Why money is held. Later phases use these.
export enum HoldReason {
  CheckDeposit = "check_deposit",
  AchPending = "ach_pending",
  // A bill payment until its cut-off (D53).
  BillpayPending = "billpay_pending",
  Staff = "staff",
  CardPending = "card_pending",
}

export enum HoldStatus {
  Active = "active",
  Released = "released",
  // The money it kept was taken, in the same transaction (D50).
  Consumed = "consumed",
}
