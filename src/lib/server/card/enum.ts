// A card's state (D56; owner, 2026-12-19). Lost is for good.
export enum CardStatus {
  Active = "active",
  Frozen = "frozen",
  Lost = "lost",
}

export enum CardRefusal {
  NotFound = "not_found",
  // A lost card can't be unfrozen, frozen or given a PIN.
  Lost = "lost",
  TooManyReports = "too_many_reports",
  // Password or code didn't match (the one message of D27).
  NotConfirmed = "not_confirmed",
  CodeRequired = "code_required",
  WeakPin = "weak_pin",
}

// Why a PIN is refused. Never the PIN itself.
export enum PinProblem {
  NotFourDigits = "not_four_digits",
  Mismatch = "mismatch",
  AllSame = "all_same",
  Straight = "straight",
  LastFour = "last_four",
}
