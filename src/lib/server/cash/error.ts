import { CashRefusal } from "./enum";

// A cash action that can't be done; nothing was changed (D104-D108).
export class CashRefused extends Error {
  constructor(
    public readonly reason: CashRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
