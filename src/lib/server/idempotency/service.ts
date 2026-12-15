import { ClientSession } from "mongoose";
import { NextRequest } from "next/server";
import config from "../config";
import { onDuplicateRetry } from "../ledger/error";
import { utils } from "../utils";
import { MessageResponse } from "../utils/enum";
import { ValueCheck } from "../utils/interface";
import IdempotencyKey from "./entity";
import { IIdempotencyKey, IStoredAnswer } from "./interface";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// The HTTP Idempotency-Key layer (D39). A key and its answer are written
// inside the money transaction, so they exist only if the money moved.
class IdempotencyService {
  // The key of a money request, or the 400 for the route to return.
  public requireKey(req: NextRequest): ValueCheck<string> {
    const key = req.headers.get(config.idempotency.header)?.trim().toLowerCase() ?? "";
    if (UUID.test(key)) return { valid: true, value: key };
    return {
      valid: false,
      response: utils.customResponse({
        status: 400,
        message: MessageResponse.Error,
        description: "This request needs an Idempotency-Key header with a UUID. Nothing moved.",
        data: null,
      }),
    };
  }

  // Of the checked body, so the order of fields or spaces doesn't matter.
  public requestHash(kind: string, body: object) {
    return utils.sha256(JSON.stringify([kind, Object.entries(body).sort(([a], [b]) => (a < b ? -1 : 1))]));
  }

  public async find(scope: string, key: string, session: ClientSession): Promise<Pick<IIdempotencyKey, "requestHash" | "responseStatus" | "responseBody"> | null> {
    return IdempotencyKey.findOne({ scope, key }, null, { session }).lean();
  }

  // A second request with the same key that ran at the same time loses here,
  // starts over, and finds the first one's answer.
  public async store(scope: string, key: string, requestHash: string, answer: IStoredAnswer, session: ClientSession) {
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + config.idempotency.keepMs);
    await onDuplicateRetry("This key was used a moment ago", () =>
      IdempotencyKey.create([{ scope, key, requestHash, responseStatus: answer.status, responseBody: answer.body, createdAt, expiresAt }], { session }),
    );
  }
}

export const idempotencyService = new IdempotencyService();
