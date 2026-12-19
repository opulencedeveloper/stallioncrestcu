import { randomUUID } from "node:crypto";
import { POST as openRoute } from "@/app/api/v1/certificates/route";
import { GET as quoteRoute } from "@/app/api/v1/certificates/quote/route";
import { GET as detailsRoute } from "@/app/api/v1/certificates/[id]/route";
import { PUT as choiceRoute } from "@/app/api/v1/certificates/[id]/maturity/route";
import { POST as closeRoute } from "@/app/api/v1/certificates/[id]/close/route";
import { GET as closeQuoteRoute } from "@/app/api/v1/certificates/[id]/close-quote/route";
import Account from "@/lib/server/account/entity";
import { AccountType } from "@/lib/server/account/enum";
import type { ICertificateDto, ICertificateQuoteDto, ICloseQuoteDto } from "@/lib/server/certificate/interface";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { call, type CallOptions } from "./http";
import { runJobs } from "./external";
import type { Payer } from "./transfers";

type Extra = Partial<CallOptions> & { key?: string };
const as = (who: Payer, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });

// The jobs that move certificates, in the order of due (D61).
export const CERTIFICATE_JOBS = [JobName.InterestAccrual, JobName.CertificateMaturity, JobName.CertificateNotice, JobName.InterestPosting];
export const runCertificateJobs = async (jobs = CERTIFICATE_JOBS) => {
  await JobLock.deleteMany({});
  return runJobs(jobs);
};

export interface OpenOptions extends Extra {
  from?: string;
  action?: "renew" | "move";
  to?: string | null;
  termsAccepted?: unknown;
  body?: object;
}

export async function openCertificate(who: Payer, amountCents: unknown, options: OpenOptions = {}) {
  const { key = randomUUID(), from = who.savings.publicId, action = "move", to, termsAccepted = true, body = {}, headers, ...extra } = options;
  const toAccountId = to === undefined ? (action === "move" ? who.checking.publicId : undefined) : to ?? undefined;
  const maturity = { action, ...(toAccountId !== undefined && { toAccountId }) };
  const response = await call(openRoute, "/api/v1/certificates", {
    method: "POST",
    body: { fromAccountId: from, amountCents, maturity, termsAccepted, ...body },
    headers: { "idempotency-key": key, ...headers },
    ...as(who, extra),
  });
  const data = response.body?.data as { certificate?: ICertificateDto; reason?: string } | null;
  return { ...response, certificate: data?.certificate ?? null, key };
}

export const quote = async (who: Payer, query = "") => (await call(quoteRoute, `/api/v1/certificates/quote${query}`, as(who))).body.data as ICertificateQuoteDto;

export async function certificateOf(who: Payer, id: string) {
  const response = await call(detailsRoute, `/api/v1/certificates/${id}`, { ...as(who), params: { id } });
  return { ...response, certificate: (response.body?.data as { certificate?: ICertificateDto } | null)?.certificate ?? null };
}

export const changeChoice = (who: Payer, id: string, body: unknown, extra: Partial<CallOptions> = {}) =>
  call(choiceRoute, `/api/v1/certificates/${id}/maturity`, { method: "PUT", body, params: { id }, ...as(who, extra) });

export async function closeQuote(who: Payer, id: string) {
  const response = await call(closeQuoteRoute, `/api/v1/certificates/${id}/close-quote`, { ...as(who), params: { id } });
  return { ...response, quote: (response.body?.data as { quote?: ICloseQuoteDto } | null)?.quote ?? null };
}

export async function closeCertificate(who: Payer, id: string, toAccountId: unknown = who.savings.publicId, { key = randomUUID(), headers, ...extra }: Extra = {}) {
  const response = await call(closeRoute, `/api/v1/certificates/${id}/close`, {
    method: "POST",
    body: { toAccountId },
    params: { id },
    headers: { "idempotency-key": key, ...headers },
    ...as(who, extra),
  });
  return { ...response, certificate: (response.body?.data as { certificate?: ICertificateDto } | null)?.certificate ?? null, key };
}

export const storedCertificate = async (publicId: string) => (await Account.findOne({ publicId, type: AccountType.Certificate }).select("+accountNumber").lean())!;
