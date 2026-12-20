import { StaffHoldRefusal } from "./enum";

// A staff hold action that can't be done; nothing was changed (D69, D70).
export class StaffHoldRefused extends Error {
  constructor(
    public readonly reason: StaffHoldRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
