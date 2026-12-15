import { LedgerErrorCode } from "./enum";

export class LedgerError extends Error {
  constructor(
    public readonly code: LedgerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LedgerError";
  }
}

const DUPLICATE_KEY = 11000;

// For writes inside ledgerService.transaction guarded by a unique index: a
// duplicate means someone else committed first, so the whole transaction
// runs again and finds what they wrote.
export async function onDuplicateRetry<T>(message: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if ((error as { code?: number }).code === DUPLICATE_KEY) throw new LedgerError(LedgerErrorCode.VersionConflict, message);
    throw error;
  }
}
