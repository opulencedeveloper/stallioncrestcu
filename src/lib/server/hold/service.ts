import mongoose, { ClientSession } from "mongoose";
import Account from "../account/entity";
import { AccountKind, AccountStatus } from "../account/enum";
import { AuditAction, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import { LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { IInitiator } from "../ledger/interface";
import Hold from "./entity";
import { HoldReason, HoldStatus } from "./enum";
import { HoldDocument, IHoldAuditExtras, IPlaceHoldRequest } from "./interface";

// Money set aside: the balance stays, the available balance goes down.
// `holdsCents` on the account and the hold itself change in one transaction
// (ledgerService.transaction).
class HoldService {
  public async place(request: IPlaceHoldRequest, session: ClientSession, audit: IHoldAuditExtras = {}): Promise<HoldDocument> {
    const { accountId, amountCents, reason, placedBy, note = null, releaseOn = null, relatedId = null, staffReason } = request;
    if (!session?.inTransaction()) throw new Error("Holds change only inside ledgerService.transaction");
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
      throw new LedgerError(LedgerErrorCode.InvalidJournal, "A hold must be whole cents above 0");
    }
    // The same guard as every debit (§4 rule 5): the account's own document,
    // so a transfer at the same moment writes it too and one of them starts
    // over. Returns the account as it was, for the available balance the
    // amount was checked against.
    const account = await Account.findOneAndUpdate(
      {
        _id: accountId,
        kind: AccountKind.Member,
        status: AccountStatus.Open,
        $expr: mongoose.trusted({ $gte: [{ $subtract: ["$balanceCents", "$holdsCents"] }, amountCents] }),
      },
      { $inc: { holdsCents: amountCents } },
      { session },
    );
    if (!account) throw new LedgerError(LedgerErrorCode.InsufficientFunds, "There isn't enough money available to hold");
    const staffFields = reason === HoldReason.Staff ? { staffReason, availableAtPlacingCents: account.balanceCents - account.holdsCents } : {};
    const [hold] = await Hold.create([{ accountId, amountCents, reason, placedBy, note, releaseOn, relatedId, ...staffFields, createdAt: clock.now() }], { session });
    await this.audit(AuditAction.HoldPlaced, hold, placedBy, session, audit);
    return hold;
  }

  // The money can be used again. A transfer's hold needs the transfer's id.
  public async release(holdId: string, by: IInitiator, session: ClientSession, relatedId: string | null = null, audit: IHoldAuditExtras & { set?: Record<string, unknown> } = {}) {
    return this.end(holdId, HoldStatus.Released, by, session, relatedId, audit);
  }

  // Right before the posting that takes this money, in its transaction.
  public async consume(holdId: string, by: IInitiator, session: ClientSession, relatedId: string | null = null) {
    return this.end(holdId, HoldStatus.Consumed, by, session, relatedId);
  }

  // Null when the hold was already over: nothing changes twice.
  private async end(holdId: string, status: HoldStatus, endedBy: IInitiator, session: ClientSession, relatedId: string | null, audit: IHoldAuditExtras & { set?: Record<string, unknown> } = {}): Promise<HoldDocument | null> {
    if (!session?.inTransaction()) throw new Error("Holds change only inside ledgerService.transaction");
    const hold = await Hold.findOneAndUpdate(
      { _id: holdId, status: HoldStatus.Active, relatedId },
      { $set: { ...audit.set, status, endedBy, endedAt: clock.now() } },
      { session, returnDocument: "after" },
    );
    if (!hold) return null;
    await Account.updateOne({ _id: hold.accountId }, { $inc: { holdsCents: -hold.amountCents } }, { session });
    await this.audit(status === HoldStatus.Consumed ? AuditAction.HoldConsumed : AuditAction.HoldReleased, hold, endedBy, session, audit);
    return hold;
  }

  // Staff actions add their role, session and reason code (Phase 6A).
  private audit(action: AuditAction, hold: HoldDocument, actor: IInitiator, session: ClientSession, extras: IHoldAuditExtras = {}) {
    return auditService.record(
      {
        actor: { ...actor, ...(extras.role && { role: extras.role }) },
        action: extras.action ?? action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Hold, id: hold.id },
        sessionId: extras.sessionId ?? null,
        reason: extras.reason ?? null,
        details: { accountId: String(hold.accountId), amountCents: hold.amountCents, reason: hold.reason, ...(hold.publicId && { holdId: hold.publicId }), ...extras.details },
      },
      session,
    );
  }
}

export const holdService = new HoldService();
