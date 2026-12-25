import { randomUUID } from "node:crypto";
import { POST as internationalRoute } from "@/app/api/v1/transfers/international/route";
import type { ITransferRecordDto } from "@/lib/server/transfer/interface";
import { call, type CallOptions } from "./http";
import type { Payer } from "./transfers";

// Transfers abroad (owner, 2026-12-25), for tests only.

// A valid IBAN for a country and the rest of the number: the check digits
// worked out here, not by the app.
export function makeIban(country: string, bban: string) {
  const digits = [...`${bban}${country}00`].map((char) => (/\d/.test(char) ? char : String(char.charCodeAt(0) - 55))).join("");
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return `${country}${String(98 - rest).padStart(2, "0")}${bban}`;
}

export const ABROAD_WORKS = makeIban("GB", "WEST12345698765432");
// Ends 5508: comes back as closed after it settles.
export const ABROAD_CLOSED = makeIban("GB", "WEST12345600005508");

type Extra = Partial<CallOptions> & { key?: string | null; body?: object };

export async function sendAbroad(who: Payer, amountCents: unknown, { key = randomUUID(), headers, body = {}, ...extra }: Extra = {}) {
  const answer = await call(internationalRoute, "/api/v1/transfers/international", {
    method: "POST",
    body: { accountId: who.checking.publicId, country: "GB", bankName: "Harbour Bank", swift: "HRBRGB2L", recipientName: "Alex Morgan", iban: ABROAD_WORKS, amountCents, ...body },
    headers: { ...(key !== null && { "idempotency-key": key }), ...headers },
    jar: who.jar,
    ip: who.ip,
    ...extra,
  });
  return { ...answer, transfer: (answer.body.data as { transfer?: ITransferRecordDto } | null)?.transfer as ITransferRecordDto };
}
