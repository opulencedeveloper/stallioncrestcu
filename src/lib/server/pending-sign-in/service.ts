import crypto from "node:crypto";
import mongoose, { ClientSession } from "mongoose";
import PendingSignIn from "./entity";
import { PendingSignInKind } from "./enum";
import { PendingSignInDocument } from "./interface";

class PendingSignInService {
  // Returns the id that goes into the browser's signed token.
  async create(kind: PendingSignInKind, subjectId: string, securityVersion: number, lifetimeSeconds: number) {
    const now = new Date();
    const tokenId = crypto.randomUUID();
    await PendingSignIn.create({
      kind,
      subjectId,
      tokenId,
      securityVersion,
      createdAt: now,
      expiresAt: new Date(now.getTime() + lifetimeSeconds * 1000),
    });
    return tokenId;
  }

  async findLive(kind: PendingSignInKind, tokenId: string, subjectId: string): Promise<PendingSignInDocument | null> {
    if (!mongoose.isValidObjectId(subjectId)) return null;
    return PendingSignIn.findOne({ kind, tokenId, subjectId, expiresAt: mongoose.trusted({ $gt: new Date() }) });
  }

  // Single use: of several requests with the same token, one gets true.
  async consume(tokenId: string): Promise<boolean> {
    const result = await PendingSignIn.deleteOne({ tokenId });
    return result.deletedCount === 1;
  }

  // A password reset, a staff lock or sign-out ends every half-finished
  // sign-in.
  async dropAll(subjectId: string, session?: ClientSession) {
    await PendingSignIn.deleteMany({ subjectId }, { session });
  }
}

export const pendingSignInService = new PendingSignInService();
