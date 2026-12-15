import crypto from "node:crypto";
import mongoose from "mongoose";
import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";
import config from "../config";
import Member from "../member/entity";
import { SessionSubjectType } from "../session/enum";
import Staff from "../staff/entity";
import { password } from "../utils/password";
import { secretBox } from "../utils/secret-box";
import { MfaMethod } from "./enum";
import { IMfa, MfaCodeUse, MfaSetupStart } from "./interface";

type MfaModel = mongoose.Model<{ mfa: IMfa }>;

// trusted(): our own operators, kept by sanitizeFilter (see db.ts).
const NOT_ENABLED = { "mfa.enabled": mongoose.trusted({ $ne: true }) };

// TOTP (RFC 6238) and recovery codes for members and staff. Secrets are
// sealed before they are stored and leave the server once, at setup.
class MfaService {
  private model(subjectType: SessionSubjectType) {
    return (subjectType === SessionSubjectType.Staff ? Staff : Member) as unknown as MfaModel;
  }

  async get(subjectType: SessionSubjectType, subjectId: string): Promise<IMfa | null> {
    const doc = await this.model(subjectType).findById(subjectId).select("+mfa");
    return doc?.mfa ?? null;
  }

  // A new key waiting for its first code; starting again replaces it. Null
  // when two-factor is already on.
  async startSetup(subjectType: SessionSubjectType, subjectId: string, accountLabel: string): Promise<MfaSetupStart | null> {
    const secret = new Secret({ size: config.mfa.secretBytes });
    const result = await this.model(subjectType).updateOne(
      { _id: subjectId, ...NOT_ENABLED },
      {
        $set: {
          "mfa.setup": {
            secretSealed: secretBox.seal(secret.base32),
            expiresAt: new Date(Date.now() + config.mfa.setupExpiresInSeconds * 1000),
          },
        },
      },
    );
    if (result.matchedCount !== 1) return null;
    const uri = this.totp(secret.base32, accountLabel).toString();
    const qrCodeDataUrl = await QRCode.toDataURL(uri, { errorCorrectionLevel: "M", margin: 2, width: config.mfa.qrCodeWidthPx });
    return { key: secret.base32, qrCodeDataUrl };
  }

  // Turns two-factor on if the code fits the waiting key. Returns the
  // recovery codes, the only time they exist unhashed; null if refused.
  async confirmSetup(subjectType: SessionSubjectType, subjectId: string, code: string): Promise<string[] | null> {
    const mfa = await this.get(subjectType, subjectId);
    if (!mfa || mfa.enabled || !mfa.setup || mfa.setup.expiresAt.getTime() <= Date.now()) return null;
    const { secretSealed } = mfa.setup;
    const step = this.matchingStep(secretSealed, code);
    if (step === null) return null;
    const { codes, hashes } = await this.newRecoveryCodes();
    const result = await this.model(subjectType).updateOne(
      { _id: subjectId, ...NOT_ENABLED, "mfa.setup.secretSealed": secretSealed },
      {
        $set: {
          mfa: { enabled: true, enabledAt: new Date(), secretSealed, lastUsedStep: step, recoveryCodeHashes: hashes, setup: null },
        },
      },
    );
    return result.modifiedCount === 1 ? codes : null;
  }

  // Accepts a 6-digit code or a recovery code, and uses it up in one atomic
  // update: of two requests with the same code, only one succeeds.
  async useCode(subjectType: SessionSubjectType, subjectId: string, code: string): Promise<MfaCodeUse | null> {
    const mfa = await this.get(subjectType, subjectId);
    if (!mfa?.enabled || !mfa.secretSealed) return null;
    const isTotp = new RegExp(`^\\d{${config.mfa.digits}}$`).test(code);
    if (isTotp) {
      const step = this.matchingStep(mfa.secretSealed, code);
      if (step === null) return null;
      const result = await this.model(subjectType).updateOne(
        {
          _id: subjectId,
          "mfa.enabled": true,
          "mfa.secretSealed": mfa.secretSealed,
          "mfa.lastUsedStep": mongoose.trusted({ $lt: step }),
        },
        { $set: { "mfa.lastUsedStep": step } },
      );
      return result.modifiedCount === 1 ? { method: MfaMethod.Totp, recoveryCodesLeft: mfa.recoveryCodeHashes.length } : null;
    }

    const normalized = this.normalizeRecoveryCode(code);
    // Every hash is checked, so the time taken doesn't tell which one fits.
    const matches = await Promise.all(mfa.recoveryCodeHashes.map((hash) => password.verify(normalized, hash)));
    const used = mfa.recoveryCodeHashes.find((_, index) => matches[index]);
    if (!used) return null;
    const result = await this.model(subjectType).updateOne(
      { _id: subjectId, "mfa.enabled": true, "mfa.recoveryCodeHashes": used },
      { $pull: { "mfa.recoveryCodeHashes": used } },
    );
    return result.modifiedCount === 1
      ? { method: MfaMethod.RecoveryCode, recoveryCodesLeft: mfa.recoveryCodeHashes.length - 1 }
      : null;
  }

  async disable(subjectType: SessionSubjectType, subjectId: string) {
    await this.model(subjectType).updateOne(
      { _id: subjectId },
      { $set: { mfa: { enabled: false, enabledAt: null, secretSealed: null, lastUsedStep: 0, recoveryCodeHashes: [], setup: null } } },
    );
  }

  // A fresh set; the old codes stop working at once.
  async replaceRecoveryCodes(subjectType: SessionSubjectType, subjectId: string): Promise<string[] | null> {
    const { codes, hashes } = await this.newRecoveryCodes();
    const result = await this.model(subjectType).updateOne(
      { _id: subjectId, "mfa.enabled": true },
      { $set: { "mfa.recoveryCodeHashes": hashes } },
    );
    return result.modifiedCount === 1 ? codes : null;
  }

  private totp(base32: string, label = "account") {
    const { issuer, digits, periodSeconds } = config.mfa;
    return new TOTP({ issuer, label, algorithm: "SHA1", digits, period: periodSeconds, secret: Secret.fromBase32(base32) });
  }

  // The 30-second step the code belongs to (now, one before or one after),
  // or null when it fits none of them.
  private matchingStep(secretSealed: string, code: string): number | null {
    const base32 = secretBox.open(secretSealed);
    if (!base32) return null;
    const timestamp = Date.now();
    const delta = this.totp(base32).validate({ token: code, timestamp, window: config.mfa.windowSteps });
    return delta === null ? null : Math.floor(timestamp / 1000 / config.mfa.periodSeconds) + delta;
  }

  private async newRecoveryCodes() {
    const { count, alphabet, groupLength, groups } = config.mfa.recoveryCodes;
    const group = () => Array.from({ length: groupLength }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
    const codes = Array.from({ length: count }, () => Array.from({ length: groups }, group).join("-"));
    const hashes = await Promise.all(codes.map((code) => password.hash(this.normalizeRecoveryCode(code))));
    return { codes, hashes };
  }

  private normalizeRecoveryCode(code: string) {
    return code.replace(/[\s-]/g, "").toUpperCase();
  }
}

export const mfaService = new MfaService();
