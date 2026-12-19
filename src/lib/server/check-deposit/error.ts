import { CheckDecisionRefusal } from "./enum";

// A staff decision that can't be made; nothing was changed.
export class CheckDecisionRefused extends Error {
  constructor(
    public readonly reason: CheckDecisionRefusal,
    public readonly status: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
