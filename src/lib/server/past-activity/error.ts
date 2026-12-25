import { PastActivityRefusal } from "./enum";

// A past activity request that can't be done; nothing was changed.
export class PastActivityRefused extends Error {
  constructor(
    public readonly reason: PastActivityRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
