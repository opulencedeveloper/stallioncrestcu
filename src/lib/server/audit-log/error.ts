import { AuditViewRefusal } from "./enum";

// A look at the audit log that was refused (D78); nothing was read.
export class AuditViewRefused extends Error {
  constructor(
    public readonly reason: AuditViewRefusal,
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
