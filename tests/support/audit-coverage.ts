import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "@/lib/server/audit/enum";
import type { IAuditLog } from "@/lib/server/audit/interface";
import { JobRun } from "@/lib/server/job/entity";
import { JobName, JobTrigger } from "@/lib/server/job/enum";
import { jobService } from "@/lib/server/job/service";
import { clock } from "@/lib/server/clock/service";
import { at, goTo } from "./external";
import Session from "@/lib/server/session/entity";
import Account from "@/lib/server/account/entity";
import EmailOutbox from "@/lib/server/email/entity";
import Member from "@/lib/server/member/entity";
import Notification from "@/lib/server/notification/entity";
import Staff from "@/lib/server/staff/entity";
import Hold from "@/lib/server/hold/entity";
import { ReversalRequest } from "@/lib/server/reversal/entity";
import { Dispute } from "@/lib/server/dispute/entity";
import type { StaffRole } from "@/lib/server/staff/enum";
import { typedNumbers } from "./ssn";

// The audit coverage check (AUD-001, architecture.md §9.1, D79): the table
// of every route, method and job, and a probe that tags each request a test
// makes, so the records that request wrote can be read back and checked.

export const USER_AGENT = "Mozilla/5.0 (Macintosh; Mac OS X 10_15_7) Chrome/160.0 Safari/537.36";
export const DEFAULT_IP = "198.51.100.10";
// Every staff note the coverage cases write: the scan proves it is in no
// audit record and nothing a member can see.
export const STAFF_NOTE = "Staff-only coverage note Q7XK";

// ----- The table -----

export interface RouteRow {
  kind: "route";
  key: string; // "POST /api/v1/transfers/internal"
  success: AuditAction[];
  refusal: AuditAction[];
}
export interface JobRow {
  kind: "job";
  key: string; // "job schedules"
  job: JobName;
  success: AuditAction[];
  refusal: AuditAction[];
}
export type Row = RouteRow | JobRow;

const ACTION_VALUES = new Set<string>(Object.values(AuditAction));
const backticked = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1]);

// Reads §9.1 of architecture.md: two tables, routes (Route | Method | On
// success | On refusal) and jobs (Job | On success | On refusal). A cell's
// actions are the backticked words that are audit actions; anything else
// in it (reason codes, notes) is for the reader.
export function readCoverageTable(file = path.join(process.cwd(), "docs/architecture.md")): Row[] {
  const text = fs.readFileSync(file, "utf8");
  const start = text.indexOf("### 9.1 Audit coverage");
  const end = text.indexOf("\n## 10.", start);
  if (start < 0 || end < 0) throw new Error("architecture.md has no §9.1 Audit coverage");
  const rows: Row[] = [];
  const actions = (cell: string) => backticked(cell).filter((word) => ACTION_VALUES.has(word)) as AuditAction[];
  for (const line of text.slice(start, end).split("\n")) {
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length === 4 && /^`\/api\//.test(cells[0])) {
      const [route] = backticked(cells[0]);
      for (const method of cells[1].split(",").map((m) => m.trim()).filter(Boolean)) {
        rows.push({ kind: "route", key: `${method} ${route}`, success: actions(cells[2]), refusal: actions(cells[3]) });
      }
    } else if (cells.length === 3 && /^`[a-z-]+`$/.test(cells[0]) && (Object.values(JobName) as string[]).includes(backticked(cells[0])[0])) {
      const job = backticked(cells[0])[0] as JobName;
      rows.push({ kind: "job", key: `job ${job}`, job, success: actions(cells[1]), refusal: actions(cells[2]) });
    }
  }
  return rows;
}

// Every backticked word in §9.1 that looks like an action ("area.thing"),
// so a misspelt or removed one fails instead of being skipped.
export function actionLikeWords(file = path.join(process.cwd(), "docs/architecture.md")) {
  const text = fs.readFileSync(file, "utf8");
  const start = text.indexOf("### 9.1 Audit coverage");
  const end = text.indexOf("\n## 10.", start);
  return [...new Set(backticked(text.slice(start, end)).filter((word) => /^[a-z_]+\.[a-z_.]+$/.test(word)))];
}

// Every route file under src/app/api and the methods it exports.
export function routeMethods(root = path.join(process.cwd(), "src/app/api")): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "route.ts") {
        const route = `/api${path.relative(root, path.dirname(full)).split(path.sep).map((part) => `/${part}`).join("")}`;
        for (const match of fs.readFileSync(full, "utf8").matchAll(/export const (GET|POST|PUT|PATCH|DELETE)\b/g)) out.push(`${match[1]} ${route}`);
      }
    }
  };
  walk(root);
  return out.sort();
}

// That New York moment, or now if the clock is already past it (the clock
// only moves forward).
export async function reach(date: string, hour = 10) {
  if (clock.now() < at(date, hour)) await goTo(date, hour);
}

// ----- The probe -----

export interface Actor {
  type: AuditActorType;
  id: string | null;
  role?: StaffRole | null;
}

interface RequestShot {
  kind: "request";
  rid: string;
  actor: Actor;
  ip: string;
  session: boolean;
  // The request named something that doesn't exist (a made-up id), so its
  // refusal has nothing to point at.
  madeUp: boolean;
  // Actions written by this request with another actor (a sign-up's
  // records before the member exists).
  by: Partial<Record<AuditAction, Actor>>;
}
interface JobShot {
  kind: "job";
  job: JobName;
  fromSeq: number;
  toSeq: number;
}

const lastSeq = async () => (await AuditLog.findOne({}, { seq: 1 }).sort({ seq: -1 }).lean())?.seq ?? 0;

export const memberActor = (id: string): Actor => ({ type: AuditActorType.Member, id });
export const staffActor = (staff: { id: string; role: StaffRole }): Actor => ({ type: AuditActorType.Staff, id: staff.id, role: staff.role });
export const ANONYMOUS: Actor = { type: AuditActorType.Anonymous, id: null };

export class Probe {
  public readonly shots: (RequestShot | JobShot)[] = [];

  // The headers for one request made as `actor`: a request id of its own,
  // so its records can be found again.
  public as(actor: Actor, { ip = DEFAULT_IP, session = true, by = {}, madeUp = false }: { ip?: string; session?: boolean; by?: RequestShot["by"]; madeUp?: boolean } = {}) {
    const rid = `cov-${randomUUID()}`;
    this.shots.push({ kind: "request", rid, actor, ip, session, by, madeUp });
    return { "x-request-id": rid };
  }

  // Runs one job as the script does; its records are those written while
  // it ran.
  public async job(job: JobName) {
    const fromSeq = await lastSeq();
    await jobService.run([job], JobTrigger.Script);
    this.shots.push({ kind: "job", job, fromSeq, toSeq: await lastSeq() });
  }
}

export interface Observed {
  seen: Set<string>; // "action/outcome"
  problems: string[];
  records: IAuditLog[];
}

const TARGET_TYPES = new Set<string>(Object.values(AuditTargetType));

// Records that are never about one thing (§9.1): a list or a search, a
// role refused before anything is read, a token nobody issued, a file
// refused before it is stored. Every other record names its target, unless
// the request named something that doesn't exist.
export const WITHOUT_TARGET = new Set<AuditAction>([
  AuditAction.StaffPermissionDenied,
  AuditAction.StaffMemberSearched,
  AuditAction.CheckDepositsListed,
  AuditAction.ReversalsListed,
  AuditAction.DisputesListed,
  AuditAction.AuditViewed,
  AuditAction.RefreshFailure,
  AuditAction.CheckImageRefused,
]);

// Reads back every record each shot wrote and checks who, what, when,
// where and from which session.
export async function observe(probe: Probe): Promise<Observed> {
  const seen = new Set<string>();
  const problems: string[] = [];
  const records: IAuditLog[] = [];
  const now = Date.now();
  for (const shot of probe.shots) {
    if (shot.kind === "request") {
      const written = await AuditLog.find({ requestId: shot.rid }).sort({ seq: 1 }).lean();
      for (const record of written) {
        records.push(record);
        const where = `${record.action}/${record.outcome} (request ${shot.rid.slice(4, 12)})`;
        seen.add(`${record.action}/${record.outcome}`);
        const actor = shot.by[record.action] ?? shot.actor;
        if (record.actor.type !== actor.type) problems.push(`${where}: actor type ${record.actor.type}, expected ${actor.type}`);
        if ((record.actor.id ?? null) !== actor.id) problems.push(`${where}: actor id ${record.actor.id}, expected ${actor.id}`);
        if (actor.type === AuditActorType.Staff && record.actor.role !== actor.role) problems.push(`${where}: role ${record.actor.role}, expected ${actor.role}`);
        if (record.ip !== shot.ip) problems.push(`${where}: ip ${record.ip}, expected ${shot.ip}`);
        if (record.userAgent !== USER_AGENT) problems.push(`${where}: user agent missing`);
        checkCommon(record, where, now, problems, shot.madeUp);
        if (shot.session && !shot.by[record.action]) {
          const session = record.sessionId && mongoose.isValidObjectId(record.sessionId) ? await Session.findById(record.sessionId).lean() : null;
          if (!session) problems.push(`${where}: no session`);
          else if (String(session.subjectId) !== actor.id) problems.push(`${where}: session of someone else`);
        }
      }
    } else {
      const written = await AuditLog.find({ seq: mongoose.trusted({ $gt: shot.fromSeq, $lte: shot.toSeq }) }).sort({ seq: 1 }).lean();
      if (!(await JobRun.exists({ job: shot.job, trigger: JobTrigger.Script }))) problems.push(`job ${shot.job}: no job_runs record with its trigger`);
      for (const record of written) {
        records.push(record);
        const where = `${record.action}/${record.outcome} (job ${shot.job})`;
        seen.add(`${record.action}/${record.outcome}`);
        if (record.actor.type !== AuditActorType.Job || record.actor.id !== shot.job) problems.push(`${where}: actor ${record.actor.type} ${record.actor.id}, expected job ${shot.job}`);
        checkCommon(record, where, now, problems);
      }
    }
  }
  return { seen, problems, records };
}

function checkCommon(record: IAuditLog, where: string, now: number, problems: string[], madeUp = false) {
  const at = record.at instanceof Date ? record.at.getTime() : NaN;
  if (!(Math.abs(now - at) < 10 * 60_000)) problems.push(`${where}: at ${record.at}`);
  if (!record.requestId && record.actor.type !== AuditActorType.Job) problems.push(`${where}: no requestId`);
  if (!Object.values(AuditOutcome).includes(record.outcome)) problems.push(`${where}: outcome ${record.outcome}`);
  if (record.target) {
    if (!TARGET_TYPES.has(record.target.type) || !record.target.id) problems.push(`${where}: target ${JSON.stringify(record.target)}`);
  } else if (!WITHOUT_TARGET.has(record.action) && !madeUp) problems.push(`${where}: no target`);
}

// The pairs a row says its requests write.
export const expectedOf = (row: Row) =>
  new Set([...row.success.map((action) => `${action}/${AuditOutcome.Success}`), ...row.refusal.map((action) => `${action}/${AuditOutcome.Failure}`)]);

// ----- The scan (AUD-001) -----

// What must never be in an audit record, read from the test database while
// a case's data is still there: every full account number, every code
// emailed, every email address in full, and the passwords and PINs the
// cases type. The staff note must also be in nothing a member can see.
export interface Secrets {
  values: Set<string>;
  memberVisible: string[];
  // How many staff-written records hold the staff note (proof the cases wrote it).
  staffNotes: number;
}

const TYPED = ["correct horse battery staple", "amber glacier compass 77", "not the password at all", "copper meadow signal 19", "2580", "1357", "1470", STAFF_NOTE];

export async function secretsNow(): Promise<Secrets> {
  // The identity and account numbers typed in the cases, with and without
  // dashes (Phase 7B, D94).
  const values = new Set<string>([...TYPED, ...typedNumbers]);
  for (const account of await Account.find({}).select("+accountNumber").lean()) if (account.accountNumber) values.add(account.accountNumber);
  for (const member of await Member.find({}).select("email").lean()) values.add(member.email);
  for (const staff of await Staff.find({}).select("email").lean()) values.add(staff.email);
  const mail = await EmailOutbox.find({}).lean();
  for (const message of mail) for (const match of `${message.subject ?? ""} ${message.text ?? ""}`.matchAll(/\b(\d{6})\b/g)) values.add(match[1]);
  const notes = await Notification.find({}).lean();
  const memberVisible = [...notes.map((note) => `${note.title} ${note.body}`), ...mail.map((message) => `${message.subject ?? ""} ${message.text ?? ""} ${message.html ?? ""}`)];
  const staffNotes = await countStaffNotes();
  return { values, memberVisible, staffNotes };
}

// Field names that would hold a secret.
const SECRET_FIELD = /password|^pin|token|secret|^code$|codes$|accountNumber|routingNumber|^ssn|sealed|cookie/i;
// A long random-looking string (a token) or a signed token.
const TOKEN_LIKE = /[A-Za-z0-9_-]{40,}|eyJ[\w-]+\.[\w-]+/;
const OBJECT_ID = /^[0-9a-f]{24}$/;
const REQUEST_ID = /^(cov-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// An email address not masked (a masked one has * before the @).
const FULL_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

export function scan(record: IAuditLog, secrets: Secrets): string[] {
  const problems: string[] = [];
  const where = `${record.action} seq ${record.seq}`;
  const walk = (value: unknown, path: string) => {
    if (value === null || value === undefined) return;
    if (typeof value === "string") {
      // A record id or a request id: neither is a secret.
      if (OBJECT_ID.test(value) || (path === ".requestId" && REQUEST_ID.test(value))) return;
      if (TOKEN_LIKE.test(value)) problems.push(`${where} ${path}: looks like a token`);
      if (FULL_EMAIL.test(value)) problems.push(`${where} ${path}: a full email address`);
      // A card's last 4 is random and shown by design (D56): equal to a PIN
      // typed in the cases only by chance, so not compared with them.
      if (path.endsWith(".last4") && /^\d{4}$/.test(value)) return;
      for (const secret of secrets.values) {
        const hit = /^\d+$/.test(secret) ? new RegExp(`(^|\\D)${secret}(\\D|$)`).test(value) : value.toLowerCase().includes(secret.toLowerCase());
        if (hit) problems.push(`${where} ${path}: holds a secret value`);
      }
      return;
    }
    if (Array.isArray(value)) return value.forEach((item, index) => walk(item, `${path}[${index}]`));
    if (value instanceof Date || value instanceof mongoose.Types.ObjectId || typeof value !== "object") return;
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_FIELD.test(key)) problems.push(`${where} ${path}.${key}: a secret field`);
      walk(inner, `${path}.${key}`);
    }
  };
  // The chain's own hashes are not secrets.
  const { hash: _hash, prevHash: _prev, _id, ...rest } = record as IAuditLog & { _id?: unknown; hash?: unknown; prevHash?: unknown };
  void _hash;
  void _prev;
  void _id;
  walk(rest, "");
  return problems;
}

// Staff-written records (holds, reversal requests, disputes, member locks)
// that hold the staff note.
async function countStaffNotes() {
  const models = [Hold, ReversalRequest, Dispute, Member] as unknown as mongoose.Model<unknown>[];
  let count = 0;
  for (const model of models) for (const doc of await model.find({}).lean()) if (JSON.stringify(doc).includes(STAFF_NOTE)) count += 1;
  return count;
}
