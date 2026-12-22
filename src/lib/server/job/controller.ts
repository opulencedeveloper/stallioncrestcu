import { NextRequest } from "next/server";
import config from "../config";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { JobName, JobTrigger } from "./enum";
import { jobService } from "./service";

const BEARER = /^Bearer (\S+)$/i;

class JobController {
  public isConfigured() {
    return config.jobs.secrets.length > 0;
  }

  // Only the header counts: a browser adds cookies by itself, never this.
  // Compared with every secret that is set, always all of them, so the time
  // doesn't tell which one matched.
  public isAllowed(req: NextRequest) {
    const given = BEARER.exec(req.headers.get("authorization") ?? "")?.[1];
    if (given === undefined) return false;
    return config.jobs.secrets.map((secret) => utils.safeEqual(given, secret)).includes(true);
  }

  // Says nothing about what the address is for or what would open it
  // (owner, 2026-12-22); npm run check:live checks it on the live site.
  public refuse() {
    return utils.customResponse({ status: 401, message: MessageResponse.Error, description: "Not allowed.", data: null });
  }

  // Without ?jobs= every job runs, as the host's scheduler calls it. With
  // it, only those named, still in the order of due: the walkthrough runs the
  // transfer jobs alone while it keeps money by hand (owner, 2026-12-19).
  // Anything else is refused before a job starts.
  public jobsFrom(req: NextRequest): JobName[] | null {
    const given = req.nextUrl.searchParams.getAll("jobs");
    if (!given.length) return Object.values(JobName);
    if (given.length > 1 || given[0].length > 200) return null;
    const names = given[0].split(",");
    const known: string[] = Object.values(JobName);
    if (!names.every((name) => known.includes(name)) || new Set(names).size !== names.length) return null;
    return Object.values(JobName).filter((job) => names.includes(job));
  }

  public refuseJobs() {
    return utils.customResponse({ status: 400, message: MessageResponse.Error, description: `jobs must name each job at most once, from: ${Object.values(JobName).join(", ")}.`, data: null });
  }

  public async runDue(names: JobName[] = Object.values(JobName)) {
    const jobs = await jobService.run(names, JobTrigger.Route);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "The jobs ran.", data: { jobs } });
  }
}

export const jobController = new JobController();
