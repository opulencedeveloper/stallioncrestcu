import mongoose, { Types } from "mongoose";
import { accountService } from "../account/service";
import AuditLog from "../audit/entity";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { IAuditLog } from "../audit/interface";
import { auditService } from "../audit/service";
import { ACTION_WORDS, TARGET_WORDS } from "../audit/words";
import Card from "../card/entity";
import { CheckDeposit } from "../check-deposit/entity";
import config from "../config";
import { Dispute } from "../dispute/entity";
import Hold from "../hold/entity";
import { staffHoldService } from "../hold/staff";
import { Journal } from "../ledger/entity";
import LinkedAccount from "../linked-account/entity";
import Member from "../member/entity";
import { memberService } from "../member/service";
import Payee from "../payee/entity";
import { ReversalRequest } from "../reversal/entity";
import { Schedule } from "../schedule/entity";
import Session from "../session/entity";
import Staff from "../staff/entity";
import { Permission } from "../staff/enum";
import { staffService } from "../staff/service";
import { Transfer } from "../transfer/entity";
import { StaffSession } from "../utils/auth";
import { calendarDate } from "../utils/calendar-date";
import { AuditFilter, AuditViewRefusal } from "./enum";
import { AuditViewRefused } from "./error";
import { IAuditActionDto, IAuditActorDto, IAuditPageDto, IAuditQuery, IAuditRowDto } from "./interface";

type AuditRecord = IAuditLog & { _id: Types.ObjectId };

// What the changes summary may show of a record's details (D78): plain
// values under these keys only. Never a note, a description, an email, a
// code or a number that isn't masked.
export const DETAIL_KEYS = [
  "amountCents",
  "at",
  "count",
  "decision",
  "deposit",
  "dispute",
  "field",
  "filters",
  "journal",
  "kind",
  "month",
  "nextPage",
  "outcome",
  "page",
  "reference",
  "request",
  "results",
  "reversalJournalId",
  "role",
  "shortfallCents",
  "status",
  "takenBackCents",
  "type",
  "view",
] as const;

// The audit log viewer (D78): read only. Support see their own actions;
// compliance_admin all. Every view and refusal is itself audited.
class AuditLogService {
  public async page(staff: StaffSession, query: IAuditQuery): Promise<IAuditPageDto> {
    const ownOnly = !staffService.can(staff.role, Permission.AuditReadAll);
    const me = ownOnly ? await Staff.findById(staff.staffId, { publicId: 1 }).lean() : null;
    if (ownOnly && query.actor && query.actor !== me?.publicId) throw new AuditViewRefused(AuditViewRefusal.ActorNotAllowed, 403, "You can see only your own actions.");
    if (query.from && query.to && query.to < query.from) throw new AuditViewRefused(AuditViewRefusal.InvalidRequest, 400, "The end date must be on or after the start date");

    // A deleted member's records are empty: nothing to show.
    const and: object[] = [{ erased: mongoose.trusted({ $ne: true }) }];
    if (query.cursor) and.push({ seq: mongoose.trusted({ $lt: query.cursor }) });
    if (query.from) and.push({ at: mongoose.trusted({ $gte: calendarDate.momentOf(query.from, 0) }) });
    if (query.to) and.push({ at: mongoose.trusted({ $lt: calendarDate.momentOf(calendarDate.addDays(query.to, 1), 0) }) });
    if (query.action) and.push({ action: query.action });
    if (query.outcome) and.push({ outcome: query.outcome });
    if (ownOnly) and.push({ "actor.type": AuditActorType.Staff, "actor.id": staff.staffId });
    else if (query.actor) {
      const actor = await staffService.findByPublicId(query.actor);
      and.push({ "actor.type": AuditActorType.Staff, "actor.id": actor ? actor.id : "none" });
    }
    if (query.member) and.push(await this.aboutMember(query.member));

    const { pageSize } = config.staff.audit;
    const found = await AuditLog.find(and.length ? { $and: and } : {}).sort({ seq: -1 }).limit(pageSize + 1).lean<AuditRecord[]>();
    const records = found.slice(0, pageSize);
    const intact = await auditService.checkRecords(records);
    const rows = await this.rows(records, intact);
    const filters = Object.values(AuditFilter).filter((name) => query[name] !== undefined && query[name] !== "");
    await this.audit(staff, AuditOutcome.Success, null, { filters, results: rows.length, nextPage: Boolean(query.cursor) });
    return { records: rows, nextCursor: found.length > pageSize ? records.at(-1)!.seq : null, ownOnly };
  }

  // The staff for the actor filter: support only themselves.
  // The filters' choices: the staff to filter by, and every action in words
  // (the Action filter; the words live only on the server).
  public async actors(staff: StaffSession): Promise<{ actors: IAuditActorDto[]; actions: IAuditActionDto[] }> {
    const ownOnly = !staffService.can(staff.role, Permission.AuditReadAll);
    const found = await Staff.find(ownOnly ? { _id: staff.staffId } : {}, { name: 1, role: 1, publicId: 1 }).sort({ name: 1 }).lean();
    return {
      actors: found.filter((each) => each.publicId).map((each) => ({ id: each.publicId!, name: staffHoldService.shortName(each.name), role: each.role })),
      actions: Object.values(AuditAction)
        .map((value) => ({ value, words: ACTION_WORDS[value] }))
        .sort((a, b) => a.words.localeCompare(b.words, "en-US")),
    };
  }

  public audit(staff: StaffSession, outcome: AuditOutcome, reason: string | null, details: { [key: string]: unknown }) {
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action: AuditAction.AuditViewed,
      outcome,
      target: null,
      sessionId: staff.sessionId,
      reason,
      details,
    });
  }

  // Records whose actor or target is the member, or whose target is one of
  // their accounts, holds, cards, transfers, schedules, payees, linked
  // accounts, check deposits, disputes, reversal requests or sessions.
  private async aboutMember(number: string) {
    const member = await memberService.findByMemberNumber(number);
    if (!member) return { _id: null };
    const memberId = member._id;
    const accounts = (await accountService.listForMember(member.id)).map((account) => account._id);
    const ids = async (model: mongoose.Model<never>, filter: object) => (await model.find(filter, { _id: 1 }).lean<{ _id: Types.ObjectId }[]>()).map(({ _id }) => String(_id));
    const [holds, cards, transfers, schedules, payees, linked, deposits, disputes, requests, sessions] = await Promise.all([
      ids(Hold as never, { accountId: mongoose.trusted({ $in: accounts }) }),
      ids(Card as never, { memberId }),
      ids(Transfer as never, { memberId }),
      ids(Schedule as never, { memberId }),
      ids(Payee as never, { memberId }),
      ids(LinkedAccount as never, { memberId }),
      ids(CheckDeposit as never, { memberId }),
      ids(Dispute as never, { memberId }),
      ids(ReversalRequest as never, { memberIds: memberId }),
      ids(Session as never, { subjectId: memberId }),
    ]);
    const targets = [String(memberId), ...accounts.map(String), ...holds, ...cards, ...transfers, ...schedules, ...payees, ...linked, ...deposits, ...disputes, ...requests, ...sessions];
    return { $or: [{ "actor.type": AuditActorType.Member, "actor.id": String(memberId) }, { "target.id": mongoose.trusted({ $in: targets }) }] };
  }

  // ----- Rows, from an allowed list of fields -----

  private async rows(records: AuditRecord[], intact: Map<number, boolean>): Promise<IAuditRowDto[]> {
    const labels = await this.labels(records);
    const staffIds = records.filter(({ actor }) => actor.type === AuditActorType.Staff && actor.id && mongoose.isValidObjectId(actor.id)).map(({ actor }) => actor.id!);
    const staff = new Map((await Staff.find({ _id: mongoose.trusted({ $in: staffIds }) }, { name: 1 }).lean()).map((each) => [String(each._id), staffHoldService.shortName(each.name)]));
    return records.map((record) => ({
      id: record.seq,
      at: record.at.toISOString(),
      actor: {
        kind: record.actor.type,
        name: record.actor.type === AuditActorType.Staff ? (staff.get(record.actor.id ?? "") ?? "Staff") : record.actor.type === AuditActorType.Job ? (record.actor.id ?? null) : null,
        role: record.actor.type === AuditActorType.Staff ? (record.actor.role ?? null) : null,
      },
      action: record.action,
      actionWords: ACTION_WORDS[record.action] ?? record.action,
      outcome: record.outcome,
      target: record.target ? { kind: TARGET_WORDS[record.target.type] ?? "Record", label: labels.get(`${record.target.type}:${record.target.id}`) ?? this.shortId(record.target.id) } : null,
      intact: intact.get(record.seq) ?? false,
      detail: {
        ip: record.ip ?? null,
        userAgent: record.userAgent ? record.userAgent.slice(0, 200) : null,
        requestId: record.requestId ?? null,
        session: record.sessionId ? record.sessionId.slice(0, 8) : null,
        reason: record.reason ? record.reason.slice(0, 64) : null,
        changes: this.changes(record.details),
      },
    }));
  }

  private changes(details: IAuditLog["details"]) {
    const out: { [key: string]: string | number | boolean | string[] } = {};
    for (const key of DETAIL_KEYS) {
      const value = details?.[key];
      if (typeof value === "number" || typeof value === "boolean") out[key] = value;
      else if (typeof value === "string") out[key] = value.slice(0, 64);
      else if (Array.isArray(value) && value.every((item) => typeof item === "string")) out[key] = (value as string[]).slice(0, 10).map((item) => item.slice(0, 32));
    }
    return out;
  }

  // A masked label for each target on the page, read in one query a kind.
  private async labels(records: AuditRecord[]) {
    const byType = new Map<AuditTargetType, string[]>();
    for (const { target } of records) if (target && mongoose.isValidObjectId(target.id)) byType.set(target.type, [...(byType.get(target.type) ?? []), target.id]);
    const labels = new Map<string, string>();
    const set = (type: AuditTargetType, id: unknown, label: string) => labels.set(`${type}:${String(id)}`, label);
    const inIds = (type: AuditTargetType) => ({ _id: mongoose.trusted({ $in: byType.get(type) ?? [] }) });
    if (byType.has(AuditTargetType.Member)) {
      for (const member of await Member.find(inIds(AuditTargetType.Member), { firstName: 1, lastName: 1, demoId: 1 }).lean()) {
        set(AuditTargetType.Member, member._id, `${staffHoldService.shortName(`${member.firstName} ${member.lastName}`)} · ••••-${memberService.memberNumber(member).slice(-4)}`);
      }
    }
    for (const id of byType.get(AuditTargetType.Account) ?? []) {
      const account = await accountService.findById(id);
      if (account) set(AuditTargetType.Account, id, account.glCode ? config.app.shortName : `${account.type.charAt(0).toUpperCase()}${account.type.slice(1)} ${accountService.maskedNumber(account)}`);
    }
    if (byType.has(AuditTargetType.Journal)) for (const journal of await Journal.find(inIds(AuditTargetType.Journal), { reference: 1 }).lean()) set(AuditTargetType.Journal, journal._id, journal.reference);
    if (byType.has(AuditTargetType.Transfer)) for (const transfer of await Transfer.find(inIds(AuditTargetType.Transfer), { reference: 1 }).lean()) set(AuditTargetType.Transfer, transfer._id, transfer.reference);
    if (byType.has(AuditTargetType.Staff)) for (const each of await Staff.find(inIds(AuditTargetType.Staff), { name: 1 }).lean()) set(AuditTargetType.Staff, each._id, staffHoldService.shortName(each.name));
    if (byType.has(AuditTargetType.Dispute)) for (const each of await Dispute.find(inIds(AuditTargetType.Dispute), { publicId: 1 }).lean()) set(AuditTargetType.Dispute, each._id, `DSP-${each.publicId.slice(0, 8).toUpperCase()}`);
    if (byType.has(AuditTargetType.ReversalRequest)) for (const each of await ReversalRequest.find(inIds(AuditTargetType.ReversalRequest), { publicId: 1 }).lean()) set(AuditTargetType.ReversalRequest, each._id, each.publicId.slice(0, 8));
    return labels;
  }

  // Never a whole internal id: the last six characters.
  private shortId(id: string) {
    return `…${id.slice(-6)}`;
  }
}

export const auditLogService = new AuditLogService();

