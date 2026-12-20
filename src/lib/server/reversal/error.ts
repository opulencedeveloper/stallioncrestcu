import { ReversalRefusal } from "./enum";

// A reversal action that can't be done; nothing was changed (D75).
export class ReversalRefused extends Error {
  constructor(
    public readonly reason: ReversalRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
