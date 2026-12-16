import { TransferRefusal } from "./enum";

// A transfer that isn't done, with what the member is told. Thrown inside
// the money transaction, so nothing of it is kept.
export class TransferRefused extends Error {
  constructor(
    public readonly reason: TransferRefusal,
    public readonly status: number,
    message: string,
    public readonly details: { field?: string; availableCents?: number; limitCents?: number; leftTodayCents?: number; leftCents?: number; endsAt?: string | null } = {},
  ) {
    super(message);
    this.name = "TransferRefused";
  }
}
