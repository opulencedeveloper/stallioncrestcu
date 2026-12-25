import mongoose, { Schema } from "mongoose";
import { AccountKind, AccountStatus, AccountType, CertificateAction, CertificateTermResult, GlCode, NormalSide } from "./enum";
import { IAccount, ICertificate, ICertificateTerm } from "./interface";

const cents = { type: Number, required: true, default: 0, validate: Number.isSafeInteger };

const whole = { type: Number, required: true, validate: Number.isSafeInteger };

const termSchema = new Schema<ICertificateTerm>(
  {
    term: whole,
    startedOn: { type: String, required: true },
    maturesOn: { type: String, required: true },
    rateBps: whole,
    apyBps: whole,
    startingBalanceCents: whole,
    endedOn: { type: String, default: null },
    result: { type: String, enum: [...Object.values(CertificateTermResult), null], default: null },
    note: { type: String, default: null },
  },
  { _id: false },
);

const certificateSchema = new Schema<ICertificate>(
  {
    termMonths: whole,
    term: whole,
    slot: { type: Number },
    startedOn: { type: String, required: true },
    maturesOn: { type: String, required: true },
    rateBps: whole,
    apyBps: whole,
    startingBalanceCents: whole,
    graceEndsOn: { type: String, default: null },
    choice: {
      action: { type: String, enum: Object.values(CertificateAction), required: true },
      toAccountId: { type: Schema.Types.ObjectId, default: null },
    },
    noticedTerm: { type: Number, required: true, default: 0 },
    fromAccountId: { type: Schema.Types.ObjectId, required: true },
    openKey: { type: String, required: true },
    openRequestHash: { type: String, required: true },
    // The early close's Idempotency-Key, kept for a late repeat (D62).
    closeKey: { type: String, default: null },
    closeRequestHash: { type: String, default: null },
    revision: { type: Number, required: true, default: 0 },
    terms: { type: [termSchema], default: [] },
    closedOn: { type: String, default: null },
  },
  { _id: false },
);

const accountSchema = new Schema<IAccount>(
  {
    kind: { type: String, enum: Object.values(AccountKind), required: true },
    type: { type: String, enum: Object.values(AccountType), required: true },
    normalSide: { type: String, enum: Object.values(NormalSide), required: true },
    status: { type: String, enum: Object.values(AccountStatus), required: true, default: AccountStatus.Open },
    memberId: { type: Schema.Types.ObjectId, ref: "Member" },
    glCode: { type: String, enum: Object.values(GlCode) },
    accountNumber: { type: String, select: false, match: /^SC\d{10}$/ },
    publicId: { type: String },
    interestRateBps: { type: Number },
    overdraftProtection: { type: Boolean },
    certificate: { type: certificateSchema, default: undefined },
    openedOn: { type: String, required: true },
    lastEffectiveDate: { type: String, default: null },
    // The last day whose end-of-day balance a job has read (D59).
    closedThrough: { type: String, default: null },
    // A Manager is adding past activity (owner, 2026-12-25): the interest
    // and fee jobs leave the account alone until they finish.
    buildingHistory: { type: Boolean, default: false },
    balanceCents: cents,
    holdsCents: { ...cents, min: 0 },
    version: { ...cents, min: 0 },
  },
  {
    timestamps: true,
    // `version` is the ledger's own lock, not Mongoose's.
    versionKey: false,
    collection: "accounts",
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.accountNumber;
        return ret;
      },
    },
  },
);

const onlyWith = (field: string) => ({ unique: true, partialFilterExpression: { [field]: { $type: "string" } } });
accountSchema.index({ accountNumber: 1 }, onlyWith("accountNumber"));
accountSchema.index({ publicId: 1 }, onlyWith("publicId"));
accountSchema.index({ glCode: 1 }, onlyWith("glCode"));
// One checking and one savings account per member (D34). Certificates are
// left out: a member can have up to 5 open ones (D60), each in a slot.
export const ONE_PER_TYPE_FILTER = { memberId: { $type: "objectId" }, type: { $in: ["checking", "savings"] } };
accountSchema.index({ memberId: 1, type: 1 }, { unique: true, partialFilterExpression: ONE_PER_TYPE_FILTER });
accountSchema.index({ memberId: 1, "certificate.slot": 1 }, { unique: true, partialFilterExpression: { "certificate.slot": { $type: "number" } } });
accountSchema.index({ memberId: 1, "certificate.openKey": 1 }, { unique: true, partialFilterExpression: { "certificate.openKey": { $type: "string" } } });
accountSchema.index({ type: 1, status: 1, "certificate.maturesOn": 1 });

const Account =
  (mongoose.models.Account as mongoose.Model<IAccount>) || mongoose.model<IAccount>("Account", accountSchema);

export default Account;
