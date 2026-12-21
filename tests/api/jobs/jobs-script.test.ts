import { spawnSync } from "node:child_process";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { JobRun } from "@/lib/server/job/entity";
import { JobTrigger } from "@/lib/server/job/enum";
import { goTo, link, NO_ACCOUNT, OUT, plainMonday, runThrough, stored, submit } from "../../support/external";
import { createPayer } from "../../support/transfers";

// The script itself, in its own process like on the laptop: it must load
// without Next.js around it. The other tests call the service directly.
const script = (...args: string[]) =>
  spawnSync("node", ["--conditions=react-server", "--import", "tsx", "scripts/jobs-run.ts", ...args], { env: { ...process.env, APP_URL: "http://localhost:3000" }, encoding: "utf8" });

describe("npm run jobs:run", () => {
  it("runs what is due, prints counts only, and stores the email of a returned transfer", async () => {
    const who = await createPayer("Jordan", "Sample", { checking: 1_000_00 });
    const linked = (await link(who, NO_ACCOUNT)).linked.id;
    const monday = plainMonday();
    await goTo(monday);
    const { reference } = (await submit(who, OUT, linked, 75_00)).transfer;
    await goTo(monday, 16);
    const cutoff = script("due");
    expect(cutoff.stderr).not.toContain("jobs failed");
    expect(cutoff.stdout).toMatch(/ach-cutoff 1 done; ach-settlement 0 done; ach-returns 0 done; check-collection 0 done; hold-release 0 done/);
    expect(cutoff.status).toBe(0);
    expect((await stored(reference)).status).toBe("processing");
    await runThrough(reference, "settled");
    await goTo((await stored(reference)).returnsOn!, 6);
    const returned = script("ach-returns");
    expect(returned.stderr).not.toContain("jobs failed");
    expect(returned.status).toBe(0);
    expect((await stored(reference)).status).toBe("returned");
    expect(await mongoose.connection.db!.collection("email_outbox").countDocuments({ text: { $regex: reference } })).toBe(1);
    expect(cutoff.stdout + returned.stdout).not.toMatch(/Jordan|Sample|75\.00|[a-z0-9]@|mongodb:/i);
    expect(await JobRun.countDocuments({ trigger: JobTrigger.Script })).toBeGreaterThan(4);
  }, 60_000);

  it("runs several jobs named, in the order of due, and only those (the 4A and 4B walkthroughs leave the month jobs out)", async () => {
    const named = script("hold-release", "ach-cutoff");
    expect(named.status).toBe(0);
    expect(named.stdout).toMatch(/: ach-cutoff 0 done; hold-release 0 done\n/);
    expect((await JobRun.find().sort({ _id: 1 }).lean()).map(({ job }) => job)).toEqual(["ach-cutoff", "hold-release"]);
    const mixed = script("ach-cutoff", "payday");
    expect(mixed.status).toBe(1);
    expect(await JobRun.countDocuments()).toBe(2);
  }, 30_000);

  it("a name that isn't a job is refused with the names, and runs nothing", async () => {
    const wrong = script("payday");
    expect(wrong.status).toBe(1);
    expect(wrong.stderr).toContain("Name a job: due, schedules, ach-cutoff, ach-settlement, ach-returns, check-collection, hold-release, interest-accrual, certificate-maturity, certificate-notice, interest-posting, monthly-fee, unused-checks");
    expect(await JobRun.countDocuments()).toBe(0);
  }, 30_000);
});
