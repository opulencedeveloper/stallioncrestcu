import { LinkedAccountRefusal } from "./enum";

export class LinkedAccountRefused extends Error {
  constructor(
    public readonly reason: LinkedAccountRefusal,
    // In use by an active schedule (D54): which one, in words.
    public readonly details: { scheduleId?: string; description?: string } = {},
  ) {
    super(reason);
    this.name = "LinkedAccountRefused";
  }
}
