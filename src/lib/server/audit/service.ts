import crypto from "node:crypto";
import mongoose, { ClientSession } from "mongoose";
import config from "../config";
import { requestContext } from "../utils/request-context";
import AuditLog from "./entity";
import { AuditActorType } from "./enum";
import { AuditChainConflict } from "./error";
import { IAuditLog, IAuditRecordInput } from "./interface";

const GENESIS_HASH = "0".repeat(64);
const DUPLICATE_KEY = 11000;

// The audit trail (architecture.md §9): who did what, when, from where.
// Append-only and hash-chained: each record's hash covers its content and
// the previous record's hash, so any edit or removal breaks the chain. Only
// a deleted member's records are emptied, each marked `erased`.
class AuditService {
  // Inside a transaction (pass its session) the record commits with the
  // money or not at all, and a lost race for the end of the chain throws
  // AuditChainConflict: the whole transaction must run again (D33). Use
  // ledgerService.transaction, which does that, and record last.
  public async record(input: IAuditRecordInput, session?: ClientSession) {
    const context = requestContext.get();
    for (let attempt = 0; attempt <= config.audit.appendRetries; attempt++) {
      const last = await AuditLog.findOne({}, { seq: 1, hash: 1 }, { session })
        .sort({ seq: -1 })
        .lean();
      const body = {
        seq: (last?.seq ?? 0) + 1,
        at: new Date(),
        actor: { type: input.actor.type, id: input.actor.id ?? null, role: input.actor.role ?? this.contextRole(input.actor, context) },
        action: input.action,
        outcome: input.outcome,
        target: input.target ?? null,
        ip: context?.ip ?? null,
        userAgent: context?.userAgent ?? null,
        requestId: context?.requestId ?? null,
        sessionId: input.sessionId ?? context?.sessionId ?? null,
        reason: input.reason ?? null,
        details: input.details ?? null,
        prevHash: last?.hash ?? GENESIS_HASH,
      };
      try {
        await AuditLog.create([{ ...body, hash: this.hashOf(body) }], { session });
        return;
      } catch (error) {
        // Another writer took this sequence number: read the new end of the
        // chain and try again, so the chain stays one line.
        if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
        // The duplicate has already aborted the transaction, and its snapshot
        // would never show the new end of the chain.
        if (session) throw new AuditChainConflict();
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 10 * (attempt + 1)));
      }
    }
    throw new Error("Could not append to the audit log");
  }

  // Recomputes every hash in order. Returns the first broken sequence
  // number, or null when the chain is intact.
  public async verifyChain(session?: ClientSession): Promise<number | null> {
    let prevHash = GENESIS_HASH;
    let expectedSeq = 1;
    for await (const doc of AuditLog.find({}, null, { session }).sort({ seq: 1 }).lean().cursor()) {
      const { _id, hash, ...body } = doc as IAuditLog & { _id: unknown };
      void _id;
      if (body.seq !== expectedSeq || body.prevHash !== prevHash || (!body.erased && this.hashOf(body) !== hash)) return body.seq;
      prevHash = hash;
      expectedSeq++;
    }
    return null;
  }

  // For the audit log viewer (D78): whether each record's hash matches its
  // content, and its prevHash the hash of the record before it. Read only;
  // the whole chain is checked by ledger:verify.
  public async checkRecords(records: (IAuditLog & { _id: unknown })[]): Promise<Map<number, boolean>> {
    const before = await AuditLog.find({ seq: mongoose.trusted({ $in: records.map(({ seq }) => seq - 1) }) }, { seq: 1, hash: 1 }).lean();
    const hashes = new Map(before.map(({ seq, hash }) => [seq, hash]));
    return new Map(
      records.map((record) => {
        const { _id, hash, ...body } = record;
        void _id;
        const previous = record.seq === 1 ? GENESIS_HASH : hashes.get(record.seq - 1);
        return [record.seq, (Boolean(body.erased) || this.hashOf(body) === hash) && previous === record.prevHash];
      }),
    );
  }

  // A staff record written on the way (a journal, a hold) names the staff
  // member but not the role: the request's own staff session says it.
  private contextRole(actor: IAuditRecordInput["actor"], context: ReturnType<typeof requestContext.get>) {
    return actor.type === AuditActorType.Staff && context?.staff && context.staff.staffId === actor.id ? context.staff.role : null;
  }

  private hashOf(body: Omit<IAuditLog, "hash">) {
    // node:crypto directly, so scripts (seed, ledger:verify) can load this
    // service without the Next.js runtime that utils/index.ts imports.
    return crypto.createHash("sha256").update(this.canonical(body)).digest("hex");
  }

  // JSON with sorted keys and ISO dates, so the same record always hashes
  // the same, whatever order MongoDB returns its fields in.
  private canonical(value: unknown): string {
    if (value instanceof Date) return JSON.stringify(value.toISOString());
    if (Array.isArray(value)) return `[${value.map((item) => this.canonical(item)).join(",")}]`;
    if (value && typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${this.canonical(item)}`).join(",")}}`;
    }
    return JSON.stringify(value ?? null);
  }
}

export const auditService = new AuditService();
