// Mirrors IPublicFacts in src/lib/server/public-site/interface.ts: the
// numbers the public pages show, read from config on the server. The page
// passes one to the other, so tsc fails if they drift apart.
export interface PublicFacts {
  savings: { rate: string; apy: string };
  certificate: { rate: string; apy: string; term: string; termMonths: number; min: string; max: string; maxOpen: number; penalty: string; grace: string; notice: string };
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
  checkDeposit: { perCheck: string; perDay: string; firstRelease: string; maxImageMb: string };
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
