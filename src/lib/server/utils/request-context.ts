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
}

export const requestContext = new RequestContext();
