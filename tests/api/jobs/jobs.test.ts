import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/internal/jobs/due/route";
import config from "@/lib/server/config";
import { externalTransferSteps } from "@/lib/server/external-transfer/steps";
import { JobLock, JobRun } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { clock } from "@/lib/server/clock/service";
import { CLOSED, goTo, IN, link, money, OUT, plainMonday, runJobs, stored, submit } from "../../support/external";
import { call, CookieJar, makeRequest, type CallOptions } from "../../support/http";
import { createSignedInStaff, exhaust } from "../../support/security";
import { createPayer, type Payer } from "../../support/transfers";
import { JOB_WORDS } from "../../../scripts/live-checks";

let who: Payer;
let linked: string;
let monday: string;
const ALL = Object.values(JobName);

// The accounts open on the Monday itself, so the month jobs of Phase 5A
// have nothing due on it whatever day the tests run.
beforeEach(async () => {
  monday = plainMonday();
  await goTo(monday);
  who = await createPayer("Jordan", "Sample", { checking: 1_000_00 });
  linked = (await link(who)).linked.id;
});
afterEach(() => vi.unstubAllEnvs());

describe("the job runner (D49)", () => {
  it("runs the jobs in order and records each one; nothing due is a run too", async () => {
    expect(ALL).toEqual([
      "schedules",
      "ach-cutoff",
      "ach-settlement",
      "ach-returns",
      "check-collection",
      "hold-release",
      "interest-accrual",
      "certificate-maturity",
      "certificate-notice",
      "interest-posting",
      "monthly-fee",
      "unused-checks",
      "unfinished-applications",
    ]);
    const quiet = await runJobs(ALL);
    expect(quiet).toEqual(ALL.map((job) => ({ job, status: "done", done: 0, failed: 0 })));
    const runs = await JobRun.find().sort({ _id: 1 }).lean();
    expect(runs.map(({ job, trigger, status, done, failed }) => [job, trigger, status, done, failed])).toEqual(ALL.map((job) => [job, "script", "done", 0, 0]));
    for (const { startedAt, finishedAt } of runs) expect(finishedAt!.getTime()).toBeGreaterThanOrEqual(startedAt.getTime());
    expect(await JobLock.countDocuments()).toBe(0);
  });

  it("one failure doesn't stop the others, is counted, and the next run finishes it", async () => {
    const references = [];
    for (let i = 0; i < 3; i++) references.push((await submit(who, OUT, linked, 10_00)).transfer.reference);
    const broken = String((await stored(references[1]))._id);
    const real = externalTransferSteps.run.bind(externalTransferSteps);
    const spy = vi.spyOn(externalTransferSteps, "run").mockImplementation((job, id) => (id === broken ? Promise.reject(new Error("broken")) : real(job, id)));
    await goTo(monday, 16);
    expect((await runJobs())[1]).toEqual({ job: "ach-cutoff", status: "partly_failed", done: 2, failed: 1 });
    expect(await Promise.all(references.map(async (reference) => (await stored(reference)).status))).toEqual(["processing", "pending", "processing"]);
    spy.mockRestore();
    expect((await runJobs())[1]).toEqual({ job: "ach-cutoff", status: "done", done: 1, failed: 0 });
    expect(await money(who.checking.id)).toEqual({ balanceCents: 970_00, holdsCents: 0, availableCents: 970_00 });
  });

  it("a lock stops overlapping runs, and one left by a crash runs out by the real time", async () => {
    await submit(who, OUT, linked, 10_00);
    await goTo(monday, 16);
    await JobLock.create({ _id: JobName.AchCutoff, holder: "crashed", expiresAt: new Date(Date.now() + 60_000) });
    expect((await runJobs([JobName.AchCutoff]))[0].status).toBe("skipped");
    // Days later by the clock of the money, but not really.
    await goTo(calendarDate.addDays(monday, 1));
    expect((await runJobs([JobName.AchCutoff]))[0].status).toBe("skipped");
    expect((await JobLock.findOne().lean())!.holder).toBe("crashed");
    await JobLock.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect((await runJobs([JobName.AchCutoff]))[0]).toMatchObject({ status: "done", done: 1 });
    expect(await JobLock.countDocuments()).toBe(0);
    expect((await JobRun.find().sort({ _id: 1 }).lean()).map(({ status }) => status)).toEqual(["skipped", "skipped", "done"]);
  });

  it("a crash in the middle: what was done stays, the rest is done once by the next run", async () => {
    for (let i = 0; i < 3; i++) await submit(who, i % 2 ? IN : OUT, linked, 10_00);
    await goTo(monday, 16);
    const [first] = await externalTransferSteps.due(JobName.AchCutoff, clock.now());
    await externalTransferSteps.run(JobName.AchCutoff, first);
    // The run that did it never got further: its record stays "running".
    await JobRun.create({ job: JobName.AchCutoff, trigger: "script" as never, status: "running" as never, startedAt: clock.now() });
    expect((await runJobs())[1]).toMatchObject({ job: "ach-cutoff", done: 2, failed: 0 });
    expect((await runJobs())[1]).toMatchObject({ job: "ach-cutoff", done: 0, failed: 0 });
    expect(await Journal.countDocuments({ type: /^ach/ })).toBe(3);
  });

  it("after days without a run, one run takes each transfer through every step, dated today", async () => {
    const good = (await submit(who, OUT, linked, 10_00)).transfer.reference;
    const bad = (await submit(who, OUT, (await link(who, CLOSED)).linked.id, 20_00)).transfer.reference;
    const incoming = (await submit(who, IN, linked, 30_00)).transfer.reference;
    const today = businessCalendar.after(monday, 6);
    await goTo(today, 8);
    expect((await runJobs()).map(({ done }) => done)).toEqual([0, 3, 3, 2, 1]);
    expect((await stored(good)).status).toBe("posted");
    expect((await stored(bad)).history!.map(({ status, at }) => [status, calendarDate.of(at)])).toEqual([["pending", monday], ["processing", today], ["posted", today], ["returned", today]]);
    expect((await stored(incoming)).completedAt).not.toBeNull();
    expect((await Journal.find({ type: /^ach/ }).lean()).every(({ effectiveDate }) => effectiveDate === today)).toBe(true);
    expect(await money(who.checking.id)).toEqual({ balanceCents: 1_020_00, holdsCents: 0, availableCents: 1_020_00 });
  });
});

describe("/api/internal/jobs/due", () => {
  const SECRET = "only-for-this-test-0123456789abcdef";
  const URL_PATH = "/api/internal/jobs/due";
  const bearer = (value: string, scheme = "Bearer") => ({ authorization: `${scheme} ${value}` });
  const runs = () => JobRun.countDocuments();
  const due = (method: "GET" | "POST", options: CallOptions = {}) => call(method === "GET" ? GET : POST, URL_PATH, { method, origin: null, csrf: "missing", ...options });

  beforeEach(async () => {
    vi.stubEnv("JOBS_SECRET", "");
    vi.stubEnv("CRON_SECRET", "");
  });

  it("404 while no secret is set, whatever is sent", async () => {
    for (const headers of [{}, bearer(""), bearer("null"), bearer("undefined")] as Record<string, string>[]) {
      for (const method of ["GET", "POST"] as const) expect((await due(method, { headers })).status).toBe(404);
    }
    expect(await runs()).toBe(0);
  });

  it.each(["JOBS_SECRET", "CRON_SECRET"])("with %s: GET and POST run what is due, and the answer holds counts only", async (name) => {
    vi.stubEnv(name, SECRET);
    const { reference } = (await submit(who, OUT, linked, 10_00)).transfer;
    await goTo(monday, 16);
    for (const [method, done] of [["GET", 1], ["POST", 0]] as const) {
      const answer = await due(method, { headers: bearer(SECRET) });
      expect(answer.status).toBe(200);
      expect(answer.body.data).toEqual({ jobs: ALL.map((job) => ({ job, status: "done", done: job === "ach-cutoff" ? done : 0, failed: 0 })) });
      expect(answer.res.headers.get("cache-control")).toContain("no-store");
      expect(answer.res.headers.getSetCookie()).toEqual([]);
      expect(JSON.stringify(answer.body)).not.toContain(reference);
    }
    expect((await JobRun.find().lean()).every(({ trigger }) => trigger === "route")).toBe(true);
    expect((await stored(reference)).status).toBe("processing");
  });

  // Vercel's own calls carry CRON_SECRET, so a different JOBS_SECRET must
  // not lock them out.
  it("both set and different: either one gets in, nothing else does", async () => {
    const CRON = "another-one-0123456789abcdef";
    vi.stubEnv("JOBS_SECRET", SECRET);
    vi.stubEnv("CRON_SECRET", CRON);
    expect((await due("GET", { headers: bearer(CRON) })).status).toBe(200);
    expect((await due("POST", { headers: bearer(SECRET) })).status).toBe(200);
    for (const wrong of [`${CRON}x`, CRON.slice(0, -1), `${SECRET} ${CRON}`, `${SECRET}${CRON}`, ""]) expect((await due("GET", { headers: bearer(wrong) })).status, wrong).toBe(401);
    expect(await runs()).toBe(2 * ALL.length);
  });

  it("each secret is compared in constant time, whichever matches", async () => {
    const CRON = "another-one-0123456789abcdef";
    vi.stubEnv("JOBS_SECRET", SECRET);
    vi.stubEnv("CRON_SECRET", CRON);
    const compared: [string, string][] = [];
    const { utils } = await import("@/lib/server/utils");
    const real = utils.safeEqual.bind(utils);
    const spy = vi.spyOn(utils, "safeEqual").mockImplementation((a: string, b: string) => {
      compared.push([a, b]);
      return real(a, b);
    });
    for (const given of [SECRET, CRON, "wrong-0123456789abcdef0123456789"]) {
      compared.length = 0;
      await due("GET", { headers: bearer(given) });
      expect(compared, given).toEqual([[given, SECRET], [given, CRON]]);
    }
    spy.mockRestore();
  });

  it("401 without the secret, with a wrong one, and with only cookies; nothing runs", async () => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    const staff = await createSignedInStaff();
    const planted = new CookieJar();
    for (const cookie of ["authorization", "JOBS_SECRET", "sc_at"]) planted.set(cookie, SECRET);
    const attempts: CallOptions[] = [
      {},
      { jar: who.jar },
      { jar: staff.jar },
      { jar: planted },
      { headers: bearer(`${SECRET}x`) },
      { headers: bearer(SECRET.slice(0, -1)) },
      { headers: bearer(SECRET.toUpperCase()) },
      { headers: bearer(SECRET, "Basic") },
      { headers: { authorization: SECRET } },
      { headers: { "x-jobs-secret": SECRET } },
    ];
    for (const method of ["GET", "POST"] as const) {
      for (const [index, options] of attempts.entries()) {
        const answer = await due(method, options);
        expect([answer.status, answer.body.data], `${method} ${index}`).toEqual([401, null]);
        expect(JSON.stringify(answer.body)).not.toContain(SECRET);
        // Says nothing about what the address is for (owner, 2026-12-22).
        expect(JSON.stringify(answer.body)).not.toMatch(JOB_WORDS);
        expect(answer.res.headers.get("cache-control")).toContain("no-store");
      }
      const inAddress = await (method === "GET" ? GET : POST)(makeRequest(`${URL_PATH}?secret=${SECRET}`, { method, origin: null, csrf: "missing" }), undefined as never);
      expect(inAddress.status).toBe(401);
    }
    expect(await runs()).toBe(0);
  });

  // The walkthrough runs only the transfer jobs while its money is kept by
  // hand (owner, 2026-12-19); the host's cron names none and gets them all.
  const named = (method: "GET" | "POST", query: string, headers: Record<string, string> = bearer(SECRET)) =>
    (method === "GET" ? GET : POST)(makeRequest(`${URL_PATH}?${query}`, { method, origin: null, csrf: "missing", headers }), undefined as never);

  it("?jobs= runs only the jobs named, in the order of due, and records only those", async () => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    for (const method of ["GET", "POST"] as const) {
      await JobRun.deleteMany({});
      const answer = await named(method, "jobs=hold-release,schedules,ach-cutoff");
      expect(answer.status).toBe(200);
      const { jobs } = ((await answer.json()) as { data: { jobs: { job: string }[] } }).data;
      expect(jobs.map(({ job }) => job)).toEqual(["schedules", "ach-cutoff", "hold-release"]);
      expect((await JobRun.find().lean()).map(({ job }) => job).sort()).toEqual(["ach-cutoff", "hold-release", "schedules"]);
    }
  });

  it("?jobs= with an unknown name, a repeat, nothing, or twice: 400, and nothing runs", async () => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    for (const query of ["jobs=schedules,payday", "jobs=schedules,schedules", "jobs=", "jobs=,", "jobs=schedules&jobs=ach-cutoff", "jobs=SCHEDULES", `jobs=${"x".repeat(500)}`]) {
      const answer = await named("GET", query);
      expect(answer.status, query).toBe(400);
      expect(JSON.stringify(await answer.json()), query).not.toContain(SECRET);
    }
    expect(await runs()).toBe(0);
  });

  it("?jobs= changes nothing about who gets in", async () => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    for (const headers of [{}, bearer(`${SECRET}x`)] as Record<string, string>[]) expect((await named("GET", "jobs=schedules", headers)).status).toBe(401);
    expect((await named("GET", `jobs=schedules&secret=${SECRET}`, {})).status).toBe(401);
    expect(await runs()).toBe(0);
  });

  it("429 per address, also for guesses, before the secret is looked at", async () => {
    vi.stubEnv("JOBS_SECRET", SECRET);
    await exhaust(RateLimitBucket.Jobs, "192.0.2.60");
    expect((await due("GET", { ip: "192.0.2.60", headers: bearer(SECRET) })).status).toBe(429);
    expect((await due("GET", { ip: "192.0.2.61", headers: bearer(SECRET) })).status).toBe(200);
    expect(config.security.rateLimits.jobs.limit).toBeGreaterThan(15);
  });
});
