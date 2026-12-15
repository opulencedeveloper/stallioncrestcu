export interface ISignInTry {
  id: string;
  at: Date;
}

export interface ISignInLock {
  // "member:<sha256 of the email>" or "staff:<…>": unknown emails count
  // too, and no email is stored.
  key: string;
  // Tries that failed, or whose outcome isn't known yet.
  tries: ISignInTry[];
  lockedUntil: Date | null;
  expiresAt: Date;
}

// One try at a password or code, counted before it is checked.
export interface SignInAttempt {
  id: string;
  key: string;
  // False while locked: the answer is a refusal, whatever was typed.
  allowed: boolean;
  // This try is the one that locks, should it fail.
  locks: boolean;
}
