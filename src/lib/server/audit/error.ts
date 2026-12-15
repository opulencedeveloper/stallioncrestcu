// Another writer took the next place in the audit chain while this
// transaction was running. Nothing was written; run the transaction again.
export class AuditChainConflict extends Error {
  constructor() {
    super("The end of the audit chain moved during this transaction");
    this.name = "AuditChainConflict";
  }
}
