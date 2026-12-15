import { HydratedDocument, Types } from "mongoose";
import { PendingSignInKind } from "./enum";

export interface IPendingSignIn {
  kind: PendingSignInKind;
  subjectId: Types.ObjectId;
  // The `jti` of the token in the browser's cookie.
  tokenId: string;
  // The account's securityVersion when the password was checked.
  securityVersion: number;
  createdAt: Date;
  expiresAt: Date;
}

export type PendingSignInDocument = HydratedDocument<IPendingSignIn>;
