import { MfaMethod } from "./enum";

export interface IMfaSetup {
  // Sealed with secretBox, like the confirmed secret.
  secretSealed: string;
  expiresAt: Date;
}

// Two-factor state, the same for members and staff. Never leaves the server
// and is never selected by default.
export interface IMfa {
  enabled: boolean;
  enabledAt: Date | null;
  secretSealed: string | null;
  // The 30-second step of the last accepted code: that step and every
  // earlier one is refused from then on (replay).
  lastUsedStep: number;
  // argon2 hashes; each is removed when its code is used.
  recoveryCodeHashes: string[];
  // Started but not confirmed: changes nothing until a code proves it.
  setup: IMfaSetup | null;
}

export interface MfaSetupStart {
  key: string;
  qrCodeDataUrl: string;
}

export interface MfaCodeUse {
  method: MfaMethod;
  recoveryCodesLeft: number;
}

export interface IMfaStatusDto {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
}

// The setup key and QR code: sent once, when a setup starts.
export interface IMfaSetupDto extends MfaSetupStart {
  expiresInSeconds: number;
}

export interface IPasswordInput {
  password: string;
}

export interface IMfaCodeInput {
  code: string;
}

export interface IPasswordAndCodeInput extends IPasswordInput, IMfaCodeInput {}
