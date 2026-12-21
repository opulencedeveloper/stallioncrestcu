// What the public pages show, as text read from config (design.md §13.6).
export interface IPublicFacts {
  savings: { rate: string; apy: string };
  certificate: {
    rate: string;
    apy: string;
    term: string;
    termMonths: number;
    min: string;
    max: string;
    maxOpen: number;
    penalty: string;
    grace: string;
    notice: string;
  };
  checking: { fee: string; waiverAverage: string };
  opening: { checking: string; savings: string };
  limits: {
    ownTransfer: string;
    memberPerTransfer: string;
    memberPerDay: string;
    newRecipient: string;
    newRecipientHours: string;
    externalPerTransfer: string;
    externalPerDay: string;
    billPayPerTransfer: string;
    billPayPerDay: string;
  };
  checkDeposit: {
    perCheck: string;
    perDay: string;
    firstRelease: string;
    maxImageMb: string;
  };
  signIn: {
    codeDigits: number;
    codeMinutes: string;
    resendSeconds: string;
    resetMinutes: string;
    lockAfter: string;
    lockWithinMinutes: string;
    lockMinutes: string;
    recoveryCodes: number;
    idleMinutes: string;
    maxHours: string;
  };
  disputeDays: string;
}
