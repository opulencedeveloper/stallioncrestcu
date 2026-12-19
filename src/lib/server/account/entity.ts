import mongoose, { Schema } from "mongoose";
import { AccountKind, AccountStatus, AccountType, GlCode, NormalSide } from "./enum";
import { IAccount } from "./interface";

const cents = { type: Number, required: true, default: 0, validate: Number.isSafeInteger };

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
    openedOn: { type: String, required: true },
    lastEffectiveDate: { type: String, default: null },
    // The last day whose end-of-day balance a job has read (D59).
    closedThrough: { type: String, default: null },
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
// One checking and one savings account per member (D34).
accountSchema.index({ memberId: 1, type: 1 }, { unique: true, partialFilterExpression: { memberId: { $type: "objectId" } } });

const Account =
  (mongoose.models.Account as mongoose.Model<IAccount>) || mongoose.model<IAccount>("Account", accountSchema);

export default Account;
