import config from "../config";
import ClockRecord from "./entity";

const ID = "offset";

// The time for everything about money: posting dates, limits, holds,
// transfers, statements, jobs (D49). Sessions, codes, two-factor, rate
// limits, stored answers and the audit log use the real time, never this.
class Clock {
  private offsetMs = 0;

  public now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }

  // Called by connectDB, so a request or script sees a move made by another
  // process. Outside the practice databases a record is never even read.
  public async refresh() {
    if (!config.db.isPractice) {
      this.offsetMs = 0;
      return;
    }
    this.offsetMs = (await ClockRecord.findById(ID).lean())?.offsetMs ?? 0;
  }

  // For tests and the walkthrough's script only. Forward only: money never
  // gets an earlier date than what is already posted.
  public async moveTo(moment: Date) {
    if (!config.db.isPractice) throw new Error("The clock can be moved only in the test and walkthrough databases");
    await this.refresh();
    const offsetMs = moment.getTime() - Date.now();
    if (!Number.isSafeInteger(offsetMs) || offsetMs < this.offsetMs) throw new Error("The clock only moves forward");
    await ClockRecord.updateOne({ _id: ID }, { $max: { offsetMs } }, { upsert: true });
    await this.refresh();
  }
}

export const clock = new Clock();
