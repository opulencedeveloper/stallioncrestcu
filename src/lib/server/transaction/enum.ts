// How an entry changes a member's balance: the words members know.
export enum TransactionDirection {
  Credit = "credit",
  Debit = "debit",
}

// Who a history page is for (D75, D76): the member's own, or staff's.
export enum HistoryView {
  Member = "member",
  Staff = "staff",
}
