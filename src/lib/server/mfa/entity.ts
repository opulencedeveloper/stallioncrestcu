import { Schema } from "mongoose";
import { IMfa, IMfaSetup } from "./interface";

// Embedded in members and staff as `mfa` (select: false there).
const mfaSetupSchema = new Schema<IMfaSetup>(
  { secretSealed: { type: String, required: true }, expiresAt: { type: Date, required: true } },
  { _id: false },
);

export const mfaSchema = new Schema<IMfa>(
  {
    enabled: { type: Boolean, required: true, default: false },
    enabledAt: { type: Date, default: null },
    secretSealed: { type: String, default: null },
    lastUsedStep: { type: Number, default: 0 },
    recoveryCodeHashes: { type: [String], default: [] },
    setup: { type: mfaSetupSchema, default: null },
  },
  { _id: false },
);
