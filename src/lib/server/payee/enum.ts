// What a biller is for (D52). Members choose by these first.
export enum BillerCategory {
  Electricity = "electricity",
  Water = "water",
  Phone = "phone",
  Internet = "internet",
  CreditCard = "credit_card",
  Insurance = "insurance",
  Rent = "rent",
}

export enum PayeeRefusal {
  NotFound = "not_found",
  AlreadyAdded = "already_added",
  TooMany = "too_many",
  // A payment to it has a step to come, or an active schedule uses it.
  InUse = "in_use",
}
