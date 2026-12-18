import { ScheduleRefusal } from "./enum";

// A request about a schedule that was refused, with what the page shows.
export class ScheduleRefused extends Error {
  constructor(
    public readonly reason: ScheduleRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ScheduleRefused";
  }
}
