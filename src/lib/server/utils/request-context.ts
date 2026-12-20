import { AsyncLocalStorage } from "node:async_hooks";
import { IRequestContext } from "./interface";

// The current request's id, address and user agent, available to the logger
// and the audit log without passing them through every call.
const storage = new AsyncLocalStorage<IRequestContext>();

class RequestContext {
  public run<T>(context: IRequestContext, fn: () => T): T {
    return storage.run(context, fn);
  }

  public get(): IRequestContext | undefined {
    return storage.getStore();
  }

  // The session a guard accepted for this request, so audit records written
  // on the way without naming one (a journal, a hold, a card) still say
  // which session it was (AUD-001, D79).
  // For staff also who and in which role, so a record about the same staff
  // member that names no role gets it.
  public setSession(sessionId: string, staff?: { staffId: string; role: string }) {
    const store = storage.getStore();
    if (!store) return;
    store.sessionId = sessionId;
    if (staff) store.staff = staff;
  }
}

export const requestContext = new RequestContext();
