import { StaffMemberRefusal } from "./enum";

// A staff request about a member that can't be done; nothing was changed.
export class StaffMemberRefused extends Error {
  constructor(
    public readonly reason: StaffMemberRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
