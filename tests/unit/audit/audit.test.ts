import { describe, expect, it } from "vitest";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditActorType, AuditOutcome } from "@/lib/server/audit/enum";
import { auditService } from "@/lib/server/audit/service";
import { requestContext } from "@/lib/server/utils/request-context";

const record = (n: number) =>
  auditService.record({
    actor: { type: AuditActorType.Member, id: `m${n}` },
    action: AuditAction.SignInSuccess,
    outcome: AuditOutcome.Success,
    details: { n },
  });

describe("audit log (AUD-001, architecture.md §9)", () => {
  it("records who, what, when and from where, with the request context", async () => {
    await requestContext.run({ requestId: "req-12345678", ip: "203.0.113.9", userAgent: "UA" }, () => record(1));
    const doc = await AuditLog.findOne().lean();
    expect(doc).toMatchObject({
      seq: 1,
      actor: { type: "member", id: "m1" },
      action: "auth.sign_in.success",
      outcome: "success",
      ip: "203.0.113.9",
      userAgent: "UA",
      requestId: "req-12345678",
    });
    expect(doc!.at).toBeInstanceOf(Date);
  });

  it("chains every record to the previous one, also under parallel writers", async () => {
    await Promise.all(Array.from({ length: 25 }, (_, i) => record(i)));
    const docs = await AuditLog.find().sort({ seq: 1 }).lean();
    expect(docs.map((d) => d.seq)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(await auditService.verifyChain()).toBeNull();
  });

  it("is append-only: every update and delete through Mongoose throws", async () => {
    await record(1);
    const doc = await AuditLog.findOne();
    await expect(AuditLog.updateOne({}, { $set: { reason: "x" } })).rejects.toThrow(/append-only/);
    await expect(AuditLog.updateMany({}, { $set: { reason: "x" } })).rejects.toThrow(/append-only/);
    await expect(AuditLog.findOneAndUpdate({}, { $set: { reason: "x" } })).rejects.toThrow(/append-only/);
    await expect(AuditLog.replaceOne({}, {})).rejects.toThrow(/append-only/);
    await expect(AuditLog.deleteOne({})).rejects.toThrow(/append-only/);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(AuditLog.findOneAndDelete({})).rejects.toThrow(/append-only/);
    doc!.reason = "edited";
    await expect(doc!.save()).rejects.toThrow(/append-only/);
    await expect(doc!.deleteOne()).rejects.toThrow(/append-only/);
    expect(await AuditLog.countDocuments()).toBe(1);
  });

  it("detects tampering that bypasses Mongoose", async () => {
    await record(1);
    await record(2);
    await record(3);
    await AuditLog.collection.updateOne({ seq: 2 }, { $set: { "details.n": 99 } });
    expect(await auditService.verifyChain()).toBe(2);
  });
});
