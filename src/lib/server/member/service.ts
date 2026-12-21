import crypto from "node:crypto";
import mongoose, { ClientSession, Types } from "mongoose";
import { isSpecimenSsn } from "../../../utils/ssn";
import config from "../config";
import { identityVault, VaultField } from "../utils/identity-vault";
import { logger } from "../utils/logger";
import { randomCode } from "../utils/random-code";
import Member from "./entity";
import { IdentityRefusal, MemberStatus } from "./enum";
import { passesIdentityCheck } from "./identity-check";
import { IEmailVerification, IIdentityDetails, IIdentityDto, IMemberAddress, INewMember, IPasswordReset, MemberDocument } from "./interface";

const DUPLICATE_KEY = 11000;

class MemberService {
  async findById(memberId: string, session?: ClientSession): Promise<MemberDocument | null> {
    return Member.findById(memberId, null, { session });
  }

  async findByEmail(email: string): Promise<MemberDocument | null> {
    return Member.findOne({ email: email.toLowerCase() });
  }

  async findByEmailWithVerification(email: string): Promise<MemberDocument | null> {
    return Member.findOne({ email: email.toLowerCase() }).select("+emailVerification");
  }

  async findByEmailForSignIn(email: string): Promise<MemberDocument | null> {
    return Member.findOne({ email: email.toLowerCase() }).select("+passwordHash +emailVerification +mfa");
  }

  async findActiveById(memberId: string, session?: ClientSession): Promise<MemberDocument | null> {
    return Member.findOne({ _id: memberId, status: MemberStatus.Active }, null, { session });
  }

  async findActiveWithPassword(memberId: string): Promise<MemberDocument | null> {
    return Member.findOne({ _id: memberId, status: MemberStatus.Active }).select("+passwordHash");
  }

  // Only active members: an unverified one can't use a reset to get around
  // email verification, and a closed or staff-locked one can't get back in.
  async findActiveByEmailWithReset(email: string): Promise<MemberDocument | null> {
    return Member.findOne({ email: email.toLowerCase(), status: MemberStatus.Active }).select("+passwordReset");
  }

  async setPasswordReset(memberId: string, passwordReset: IPasswordReset) {
    await Member.updateOne({ _id: memberId, status: MemberStatus.Active }, { $set: { passwordReset } });
  }

  async cancelPasswordReset(memberId: string) {
    await Member.updateOne({ _id: memberId }, { $set: { passwordReset: null } });
  }

  // Atomically uses one attempt at this code; false once they are used up.
  async consumeResetAttempt(memberId: string, codeHash: string): Promise<boolean> {
    const result = await Member.updateOne(
      {
        _id: memberId,
        "passwordReset.codeHash": codeHash,
        "passwordReset.attempts": mongoose.trusted({ $lt: config.passwordReset.maxAttempts }),
      },
      { $inc: { "passwordReset.attempts": 1 } },
    );
    return result.modifiedCount === 1;
  }

  // Swaps the password and uses up the code in one update, so a code works
  // once. Two-factor stays on; an unconfirmed setup is dropped.
  async resetPassword(memberId: string, codeHash: string, passwordHash: string): Promise<boolean> {
    const result = await Member.updateOne(
      { _id: memberId, status: MemberStatus.Active, "passwordReset.codeHash": codeHash },
      { $set: { passwordHash, passwordReset: null, "mfa.setup": null }, $inc: { securityVersion: 1 } },
    );
    return result.modifiedCount === 1;
  }

  async securityVersion(memberId: string): Promise<number | null> {
    const member = await Member.findOne({ _id: memberId, status: MemberStatus.Active }, { securityVersion: 1 });
    return member ? member.securityVersion : null;
  }

  // A new membership application, waiting for its email code. A Member
  // number collision (1 in ~10^12) just draws another one.
  async createPending({ identity, ...input }: INewMember): Promise<MemberDocument> {
    const _id = new Types.ObjectId();
    for (let attempt = 0; ; attempt++) {
      try {
        const member = await Member.create({
          _id,
          ...input,
          ...(identity && this.identityOf(String(_id), identity)),
          demoId: await this.newMemberNumber(),
          publicId: this.newPublicId(),
          status: MemberStatus.PendingVerification,
          termsAcceptedAt: new Date(),
        });
        logger.info("Member application created", { memberId: member.id });
        return member;
      } catch (error) {
        const duplicate = (error as { code?: number; keyPattern?: Record<string, number> });
        if (duplicate.code === DUPLICATE_KEY && duplicate.keyPattern?.demoId && attempt < 3) continue;
        throw error;
      }
    }
  }

  // Lets someone restart an abandoned sign-up instead of the email staying
  // tied to an application nobody can verify. Only while still pending.
  async restartPending(memberId: string, { identity, ...input }: INewMember): Promise<MemberDocument | null> {
    const { occupation, ...details } = identity ? this.identityOf(memberId, identity) : {};
    return Member.findOneAndUpdate(
      { _id: memberId, status: MemberStatus.PendingVerification },
      { $set: { ...input, ...details, ...(occupation && { occupation }), termsAcceptedAt: new Date() }, ...(!occupation && { $unset: { occupation: 1 } }) },
      { returnDocument: "after" },
    );
  }

  addressDto({ address }: Pick<MemberDocument, "address">): IMemberAddress {
    const { line1, line2, city, state, zip } = address;
    return { line1, ...(line2 && { line2 }), city, state, zip };
  }

  // ----- Identity details (D93-D98) -----

  // What is stored of them: the number sealed for this member, its last 4,
  // and the hash that keeps it to one membership.
  private identityOf(memberId: string, { ssn, citizenship, employmentStatus, occupation, eligibility }: IIdentityDetails) {
    return {
      ssn: {
        sealed: identityVault.seal(VaultField.Ssn, memberId, ssn),
        last4: ssn.slice(-4),
        ...(!isSpecimenSsn(ssn) && { hash: identityVault.hash(VaultField.Ssn, ssn) }),
      },
      citizenship,
      employmentStatus,
      ...(occupation && { occupation }),
      eligibility,
      electronicConsentAt: new Date(),
    };
  }

  // Whether a waiting application may open, inside the transaction that
  // would open it. Always the same work, so the time says nothing.
  async refusalToOpen(memberId: string, session: ClientSession): Promise<IdentityRefusal | null> {
    const member = await Member.findById(memberId, null, { session }).select("+ssn.hash");
    const { ssn, citizenship } = member ?? {};
    const isInUse = await this.isNumberInUse(ssn?.hash, session);
    if (!ssn || !citizenship) return IdentityRefusal.DetailsMissing;
    if (!passesIdentityCheck({ citizenship, last4: ssn.last4 })) return IdentityRefusal.IdentityCheck;
    return isInUse ? IdentityRefusal.NumberInUse : null;
  }

  private async isNumberInUse(hash: string | undefined, session: ClientSession): Promise<boolean> {
    const found = await Member.exists({ "ssn.hash": hash ?? "none", emailVerifiedAt: mongoose.trusted({ $type: "date" }) }).session(session);
    return Boolean(found);
  }

  // A declined application goes whole: its email is free again, and only
  // the audit record says it was there (D96, D97).
  async deletePending(memberId: string, session: ClientSession): Promise<boolean> {
    const { deletedCount } = await Member.deleteOne({ _id: memberId, status: MemberStatus.PendingVerification }, { session });
    return deletedCount === 1;
  }

  // Never verified, so long after the last code. A code that never left
  // has no time of its own: then the record's last change counts.
  async dueUnverified(): Promise<string[]> {
    const found = await Member.find(this.unverifiedFilter(), { _id: 1 }).sort({ _id: 1 }).lean();
    return found.map(({ _id }) => String(_id));
  }

  async deleteUnverified(memberId: string, session: ClientSession): Promise<boolean> {
    const { deletedCount } = await Member.deleteOne({ _id: memberId, ...this.unverifiedFilter() }, { session });
    return deletedCount === 1;
  }

  private unverifiedFilter() {
    const since = new Date(Date.now() - config.members.keepUnverifiedMs);
    return {
      status: MemberStatus.PendingVerification,
      $or: [
        { "emailVerification.sentAt": mongoose.trusted({ $gt: new Date(0), $lte: since }) },
        { "emailVerification.sentAt": new Date(0), updatedAt: mongoose.trusted({ $lte: since }) },
        { emailVerification: null, updatedAt: mongoose.trusted({ $lte: since }) },
      ],
    };
  }

  // "Finish your details" (D98), only while they are missing. Null when
  // they were taken, "present" when nothing was missing.
  async addIdentity(memberId: string, identity: IIdentityDetails, session: ClientSession): Promise<IdentityRefusal | "present" | null> {
    const details = this.identityOf(memberId, identity);
    const isInUse = await this.isNumberInUse(details.ssn.hash, session);
    if (!(await Member.exists({ _id: memberId, ssn: null }).session(session))) return "present";
    if (!passesIdentityCheck({ citizenship: identity.citizenship, last4: details.ssn.last4 })) return IdentityRefusal.IdentityCheck;
    if (isInUse) return IdentityRefusal.NumberInUse;
    await Member.updateOne({ _id: memberId, ssn: null }, { $set: details }, { session });
    return null;
  }

  // What the member and staff see of them: the last 4 only (D99).
  identityDto({ ssn, citizenship, employmentStatus, occupation, eligibility }: Pick<MemberDocument, "ssn" | "citizenship" | "employmentStatus" | "occupation" | "eligibility">): IIdentityDto | null {
    if (!ssn || !citizenship || !employmentStatus || !eligibility) return null;
    return { ssnLast4: ssn.last4, citizenship, employmentStatus, occupation: occupation ?? null, eligibility };
  }

  async setEmailVerification(memberId: string, emailVerification: IEmailVerification) {
    return Member.findOneAndUpdate(
      { _id: memberId, status: MemberStatus.PendingVerification },
      { $set: { emailVerification } },
      { returnDocument: "after" },
    );
  }

  // The code never left: sending it again needs no waiting.
  async verificationNotSent(memberId: string, codeHash: string) {
    await Member.updateOne({ _id: memberId, "emailVerification.codeHash": codeHash }, { $set: { "emailVerification.sentAt": new Date(0) } });
  }

  // The notice about a sign-up with a member's address goes out as often as
  // a new code would, so trying twice doesn't show which addresses belong
  // to a member. Atomic: of two at once, one sends.
  async claimExistingNotice(memberId: string): Promise<boolean> {
    const now = new Date();
    const since = new Date(now.getTime() - config.otp.resendCooldownSeconds * 1000);
    const result = await Member.updateOne(
      { _id: memberId, $or: [{ existingNoticeAt: null }, { existingNoticeAt: mongoose.trusted({ $lte: since }) }] },
      { $set: { existingNoticeAt: now } },
      { timestamps: false },
    );
    return result.modifiedCount === 1;
  }

  async existingNoticeNotSent(memberId: string) {
    await Member.updateOne({ _id: memberId }, { $set: { existingNoticeAt: null } }, { timestamps: false });
  }

  // Atomically uses one attempt; false once the limit is reached, so
  // parallel guesses can't exceed it.
  async consumeVerificationAttempt(memberId: string): Promise<boolean> {
    const result = await Member.updateOne(
      {
        _id: memberId,
        status: MemberStatus.PendingVerification,
        // trusted(): our own operator, kept by sanitizeFilter (see db.ts).
        "emailVerification.attempts": mongoose.trusted({ $lt: config.otp.maxAttempts }),
      },
      { $inc: { "emailVerification.attempts": 1 } },
    );
    return result.modifiedCount === 1;
  }

  async markVerified(memberId: string, session: ClientSession): Promise<MemberDocument | null> {
    return Member.findOneAndUpdate(
      { _id: memberId, status: MemberStatus.PendingVerification },
      { $set: { status: MemberStatus.Active, emailVerifiedAt: new Date(), emailVerification: null } },
      { returnDocument: "after", session },
    );
  }

  // Scripts only: a member whose email is already verified.
  async createVerified({ identity, ...input }: Omit<INewMember, "emailVerification">, session: ClientSession): Promise<MemberDocument> {
    const now = new Date();
    const _id = new Types.ObjectId();
    const details = { _id, ...input, ...(identity && this.identityOf(String(_id), identity)), demoId: await this.newMemberNumber(), publicId: this.newPublicId(), status: MemberStatus.Active, termsAcceptedAt: now, emailVerifiedAt: now };
    const [member] = await Member.create([details], { session });
    return member;
  }

  // Seed script only: one field of a seeded member, and only while it still
  // holds the old value. False when there was nothing to change.
  async replaceLastName(memberId: string, from: string, to: string, session: ClientSession): Promise<boolean> {
    const result = await Member.updateOne({ _id: memberId, lastName: from }, { $set: { lastName: to } }, { session, timestamps: false });
    return result.modifiedCount === 1;
  }

  // The seed only (owner, 2026-12-21): the street address, when it is still
  // exactly the old one.
  async replaceAddressLine1(memberId: string, from: string, to: string, session: ClientSession): Promise<boolean> {
    const result = await Member.updateOne({ _id: memberId, "address.line1": from }, { $set: { "address.line1": to } }, { session, timestamps: false });
    return result.modifiedCount === 1;
  }

  // A member from before Phase 6A gets a public id at their next sign-in,
  // or from the seed (D68). True when one was given now; a lost race or an
  // id already there changes nothing.
  async ensurePublicId(memberId: string, session?: ClientSession): Promise<boolean> {
    const result = await Member.updateOne({ _id: memberId, publicId: null }, { $set: { publicId: this.newPublicId() } }, { session, timestamps: false });
    return result.modifiedCount === 1;
  }

  async findByPublicId(publicId: string, session?: ClientSession): Promise<MemberDocument | null> {
    return Member.findOne({ publicId }, null, { session });
  }

  async recordSignIn(memberId: string) {
    await Member.updateOne({ _id: memberId }, { $set: { lastSignInAt: new Date() } });
  }

  // As members see it: older records carry a prefix that is no longer shown.
  memberNumber(member: { demoId: string }) {
    const { oldDemoIdPrefix } = config.demo;
    return member.demoId.startsWith(oldDemoIdPrefix) ? member.demoId.slice(oldDemoIdPrefix.length) : member.demoId;
  }

  // Someone another member wants to pay (D42): by exact email or by Member
  // number as it is shown, older ones included. Always the same two
  // lookups, whatever was typed. The caller decides who may be paid.
  async findByEmailOrNumber(text: string): Promise<MemberDocument | null> {
    const { oldDemoIdPrefix, demoIdAlphabet, demoIdGroupLength } = config.demo;
    const group = `([${demoIdAlphabet}]{${demoIdGroupLength}})`;
    const [, first, second] = new RegExp(`^${group}-?${group}$`).exec(text.trim().toUpperCase()) ?? [];
    const number = first ? `${first}-${second}` : "";
    const found = await Member.find({ $or: [{ email: text.trim().toLowerCase() }, { demoId: mongoose.trusted({ $in: [number, `${oldDemoIdPrefix}${number}`] }) }] }).limit(2);
    // Two people for one number can't happen (newMemberNumber); if it ever
    // did, nobody is paid by guessing.
    return found.length === 1 ? found[0] : null;
  }

  // By Member number as it is shown, older ones included (the audit log
  // viewer's target filter, D78). Null for anything else.
  async findByMemberNumber(text: string): Promise<MemberDocument | null> {
    const { oldDemoIdPrefix, demoIdAlphabet, demoIdGroupLength } = config.demo;
    const group = `([${demoIdAlphabet}]{${demoIdGroupLength}})`;
    const [, first, second] = new RegExp(`^${group}-?${group}$`).exec(text.trim().toUpperCase()) ?? [];
    if (!first) return null;
    const number = `${first}-${second}`;
    return Member.findOne({ demoId: mongoose.trusted({ $in: [number, `${oldDemoIdPrefix}${number}`] }) });
  }

  // "Riley E.": all another member ever sees of someone.
  maskedName(member: { firstName: string; lastName: string }) {
    const [initial = ""] = member.lastName.trim();
    return `${member.firstName.trim()} ${initial.toUpperCase()}.`;
  }

  // Not one an older record already shows either. The unique index decides
  // when two sign-ups draw the same number at once.
  private async newMemberNumber() {
    for (;;) {
      const number = this.generateMemberNumber();
      if (!(await Member.exists({ demoId: `${config.demo.oldDemoIdPrefix}${number}` }))) return number;
    }
  }

  private newPublicId() {
    return randomCode(config.accounts.publicIdAlphabet, config.staff.members.publicIdLength);
  }

  // "K7QF-2MXP": letters and digits from an alphabet without 0/O/1/I,
  // never a 9-digit number, so it can't be mistaken for an SSN or ITIN (D93).
  generateMemberNumber() {
    const { demoIdAlphabet, demoIdGroupLength, demoIdGroups } = config.demo;
    const groups = Array.from({ length: demoIdGroups }, () =>
      Array.from({ length: demoIdGroupLength }, () => demoIdAlphabet[crypto.randomInt(demoIdAlphabet.length)]).join(""),
    );
    return groups.join("-");
  }
}

export const memberService = new MemberService();
