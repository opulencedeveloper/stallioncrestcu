import { DisputeRefusal } from "./enum";

// A dispute action that can't be done; nothing was changed (D76, D77).
export class DisputeRefused extends Error {
  constructor(
    public readonly reason: DisputeRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
