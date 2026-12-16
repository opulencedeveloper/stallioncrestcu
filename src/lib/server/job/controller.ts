import { NextRequest } from "next/server";
import config from "../config";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { JobName, JobTrigger } from "./enum";
import { jobService } from "./service";

const BEARER = /^Bearer (\S+)$/i;

class JobController {
  public isConfigured() {
    return config.jobs.secret !== null;
  }

  // Only the header counts: a browser adds cookies by itself, never this.
  public isAllowed(req: NextRequest) {
    const given = BEARER.exec(req.headers.get("authorization") ?? "")?.[1];
    const secret = config.jobs.secret;
    return given !== undefined && secret !== null && utils.safeEqual(given, secret);
  }

  public refuse() {
    return utils.customResponse({ status: 401, message: MessageResponse.Error, description: "This address is for the scheduler only.", data: null });
  }

  public async runDue() {
    const jobs = await jobService.run(Object.values(JobName), JobTrigger.Route);
    return utils.customResponse({ status: 200, message: MessageResponse.Success, description: "The jobs ran.", data: { jobs } });
  }
}

export const jobController = new JobController();
