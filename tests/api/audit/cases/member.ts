import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { GET as pendingTransfers } from "@/app/api/v1/accounts/[id]/pending-transfers/route";
import { GET as accountGet } from "@/app/api/v1/accounts/[id]/route";
import { GET as statementGet } from "@/app/api/v1/accounts/[id]/statements/[period]/route";
import { GET as statementList } from "@/app/api/v1/accounts/[id]/statements/route";
import { GET as exportCsv } from "@/app/api/v1/accounts/[id]/transactions/export/route";
import { GET as history } from "@/app/api/v1/accounts/[id]/transactions/route";
import { GET as accountList } from "@/app/api/v1/accounts/route";
import { POST as freezeRoute } from "@/app/api/v1/cards/[id]/freeze/route";
import { POST as pinRoute } from "@/app/api/v1/cards/[id]/pin/route";
import { POST as reportLostRoute } from "@/app/api/v1/cards/[id]/report-lost/route";
import { GET as cardGet } from "@/app/api/v1/cards/[id]/route";
import { POST as unfreezeRoute } from "@/app/api/v1/cards/[id]/unfreeze/route";
import { GET as cardList } from "@/app/api/v1/cards/route";
import { GET as closeQuoteRoute } from "@/app/api/v1/certificates/[id]/close-quote/route";
import { GET as certificateGet } from "@/app/api/v1/certificates/[id]/route";
import { GET as certificateQuote } from "@/app/api/v1/certificates/quote/route";
import { GET as depositImage } from "@/app/api/v1/check-deposits/[id]/images/[side]/route";
import { GET as depositGet } from "@/app/api/v1/check-deposits/[id]/route";
import { GET as depositList } from "@/app/api/v1/check-deposits/route";
import { GET as sampleRoute } from "@/app/api/v1/check-deposits/sample/route";
import { GET as bankList } from "@/app/api/v1/linked-accounts/banks/route";
import { GET as linkedList } from "@/app/api/v1/linked-accounts/route";
import { GET as notificationGet } from "@/app/api/v1/notifications/[id]/route";
import { POST as readAll } from "@/app/api/v1/notifications/read-all/route";
import { POST as markRead } from "@/app/api/v1/notifications/read/route";
import { GET as notificationList } from "@/app/api/v1/notifications/route";
import { GET as unreadCount } from "@/app/api/v1/notifications/unread-count/route";
import { GET as billerList } from "@/app/api/v1/payees/billers/route";
import { GET as payeeList } from "@/app/api/v1/payees/route";
import { GET as scheduleGet } from "@/app/api/v1/schedules/[id]/route";
import { GET as scheduleList } from "@/app/api/v1/schedules/route";
import { GET as transferGet } from "@/app/api/v1/transfers/[reference]/route";
import { GET as externalSchedule } from "@/app/api/v1/transfers/external/schedule/route";
import { GET as transferList } from "@/app/api/v1/transfers/route";
import { JournalType } from "@/lib/server/ledger/enum";
import { Journal } from "@/lib/server/ledger/entity";
import { memberActor, type Probe } from "../../../support/audit-coverage";
import { reach } from "../../../support/audit-coverage";
import { openCertificate, changeChoice, closeCertificate } from "../../../support/certificates";
import { photo, submitDeposit, upload } from "../../../support/checks";
import { cancel, link, rename, runThrough, submit, unlink, WORKS, OUT } from "../../../support/external";
import { call, makeRequest, type CallOptions } from "../../../support/http";
import { addPayee, payBill, removePayee, renamePayee } from "../../../support/payees";
import { quoteDispute, submitDispute, myDisputes, myDispute, withdrawDispute } from "../../../support/reversals";
import { cancelSchedule, changeSchedule, createSchedule, ownMonthly, skipSchedule } from "../../../support/schedules";
import { createPayer, find, pay, payMember, protect, sendOwn, type Payer } from "../../../support/transfers";
import type { Case } from "./auth";

const PASSWORD = "correct horse battery staple";
// An id nobody has: a refusal that writes nothing.
const MADE_UP = "ZZZZZZZZZZZZ";
type Handler = Parameters<typeof call>[0];
// A read by the member, tagged.
const read = (probe: Probe, who: Payer, handler: Handler, url: string, params?: Record<string, string>, extra: Partial<CallOptions> = {}) =>
  call(handler, url, { jar: who.jar, ip: who.ip, ...(params && { params }), headers: probe.as(memberActor(who.id), { ip: who.ip }), ...extra });
const tag = (probe: Probe, who: Payer) => ({ headers: probe.as(memberActor(who.id), { ip: who.ip }) });
const day = (offset: number) => {
  const date = new Date(Date.UTC(2027, 2, 8 + offset));
  return date.toISOString().slice(0, 10);
};
const cardOf = async (who: Payer) => ((await call(cardList, "/api/v1/cards", { jar: who.jar, ip: who.ip })).body.data as { current: { id: string } }).current.id;
const cardWrite = (handler: Handler, action: string) => (probe: Probe, who: Payer, id: string, body?: unknown) =>
  call(handler, `/api/v1/cards/${id}/${action}`, { method: "POST", jar: who.jar, ip: who.ip, params: { id }, ...(body !== undefined && { body }), ...tag(probe, who) });

// A posted bill payment of $60.00 past its return day (E9), and a member
// who can dispute it.
async function paidBill() {
  await reach("2027-03-09", 10);
  const member = await createPayer("Jordan", "Sample", { checking: 56000, savings: 10000 });
  const { payee } = await addPayee(member, ["velmorra-electric", "4410"]);
  const sent = await payBill(member, payee.id, 6000);
  await runThrough(sent.transfer.reference, "returned");
  const journal = (await Journal.findOne({ type: JournalType.Billpay }).sort({ _id: -1 }).lean())!;
  await reach("2027-03-20", 10);
  return { member, reference: journal.reference, body: { accountId: member.checking.publicId!, reference: journal.reference, reason: "not_received", amountCents: 6000, description: "The biller says it never arrived." } };
}

export const memberCases: Record<string, Case> = {
  "GET /api/v1/accounts": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, accountList, "/api/v1/accounts")).status).toBe(200);
  },
  "GET /api/v1/accounts/[id]": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, accountGet, `/api/v1/accounts/${who.checking.publicId}`, { id: who.checking.publicId! })).status).toBe(200);
  },
  "PUT /api/v1/accounts/[id]/overdraft-protection": async (probe) => {
    const who = await createPayer();
    expect((await protect(who, true, tag(probe, who))).status).toBe(200);
    expect((await protect(who, false, tag(probe, who))).status).toBe(200);
    // Not a checking account.
    expect((await protect(who, true, { id: who.savings.publicId!, ...tag(probe, who) })).status).toBeGreaterThanOrEqual(400);
  },
  "GET /api/v1/accounts/[id]/pending-transfers": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, pendingTransfers, `/api/v1/accounts/${who.checking.publicId}/pending-transfers`, { id: who.checking.publicId! })).status).toBe(200);
  },
  "GET /api/v1/accounts/[id]/statements": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, statementList, `/api/v1/accounts/${who.checking.publicId}/statements`, { id: who.checking.publicId! })).status).toBe(200);
  },
  "GET /api/v1/accounts/[id]/statements/[period]": async (probe) => {
    await reach("2027-02-10", 10);
    const who = await createPayer();
    await reach("2027-03-08", 10);
    const answer = await read(probe, who, statementGet, `/api/v1/accounts/${who.checking.publicId}/statements/2027-02`, { id: who.checking.publicId!, period: "2027-02" });
    expect(answer.status).toBe(200);
  },
  "GET /api/v1/accounts/[id]/transactions": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, history, `/api/v1/accounts/${who.checking.publicId}/transactions`, { id: who.checking.publicId! })).status).toBe(200);
  },
  "GET /api/v1/accounts/[id]/transactions/export": async (probe) => {
    const who = await createPayer();
    const res = await exportCsv(makeRequest(`/api/v1/accounts/${who.checking.publicId}/transactions/export`, { jar: who.jar, ip: who.ip, ...tag(probe, who) }), { params: Promise.resolve({ id: who.checking.publicId }) } as never);
    expect(res.status).toBe(200);
  },

  "GET /api/v1/cards": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, cardList, "/api/v1/cards")).status).toBe(200);
  },
  "GET /api/v1/cards/[id]": async (probe) => {
    const who = await createPayer();
    const id = await cardOf(who);
    expect((await read(probe, who, cardGet, `/api/v1/cards/${id}`, { id })).status).toBe(200);
  },
  "POST /api/v1/cards/[id]/freeze": async (probe) => {
    const who = await createPayer();
    expect((await cardWrite(freezeRoute, "freeze")(probe, who, await cardOf(who))).status).toBe(200);
    expect((await cardWrite(freezeRoute, "freeze")(probe, who, MADE_UP)).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/cards/[id]/unfreeze": async (probe) => {
    const who = await createPayer();
    const id = await cardOf(who);
    await call(freezeRoute, `/api/v1/cards/${id}/freeze`, { method: "POST", jar: who.jar, ip: who.ip, params: { id } });
    expect((await cardWrite(unfreezeRoute, "unfreeze")(probe, who, id)).status).toBe(200);
    expect((await cardWrite(unfreezeRoute, "unfreeze")(probe, who, MADE_UP)).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/cards/[id]/report-lost": async (probe) => {
    const who = await createPayer();
    expect((await cardWrite(reportLostRoute, "report-lost")(probe, who, await cardOf(who))).status).toBe(200);
    expect((await cardWrite(reportLostRoute, "report-lost")(probe, who, MADE_UP)).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/cards/[id]/pin": async (probe) => {
    const who = await createPayer();
    const id = await cardOf(who);
    const pin = cardWrite(pinRoute, "pin");
    expect((await pin(probe, who, id, { password: PASSWORD, pin: "2580", pinAgain: "2580" })).status).toBe(200);
    expect((await pin(probe, who, id, { password: PASSWORD, pin: "1357", pinAgain: "1357" })).status).toBe(200);
    expect((await pin(probe, who, id, { password: "not the password at all", pin: "1470", pinAgain: "1470" })).status).toBe(400);
  },

  "POST /api/v1/certificates": async (probe) => {
    const who = await createPayer("Avery", "Sample", { savings: 1_000_000 });
    expect((await openCertificate(who, 500_000, tag(probe, who))).status).toBe(201);
    expect((await openCertificate(who, 900_000, tag(probe, who))).status).toBe(422);
  },
  "GET /api/v1/certificates/quote": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, certificateQuote, "/api/v1/certificates/quote?amountCents=50000")).status).toBe(200);
  },
  "GET /api/v1/certificates/[id]": async (probe) => {
    const who = await createPayer("Avery", "Sample", { savings: 1_000_000 });
    const { certificate } = await openCertificate(who, 500_000);
    expect((await read(probe, who, certificateGet, `/api/v1/certificates/${certificate!.id}`, { id: certificate!.id })).status).toBe(200);
  },
  "PUT /api/v1/certificates/[id]/maturity": async (probe) => {
    const who = await createPayer("Avery", "Sample", { savings: 1_000_000 });
    const { certificate } = await openCertificate(who, 500_000);
    expect((await changeChoice(who, certificate!.id, { action: "renew" }, tag(probe, who))).status).toBe(200);
    expect((await changeChoice(who, MADE_UP, { action: "renew" }, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "GET /api/v1/certificates/[id]/close-quote": async (probe) => {
    const who = await createPayer("Avery", "Sample", { savings: 1_000_000 });
    const { certificate } = await openCertificate(who, 500_000);
    expect((await read(probe, who, closeQuoteRoute, `/api/v1/certificates/${certificate!.id}/close-quote`, { id: certificate!.id })).status).toBe(200);
  },
  "POST /api/v1/certificates/[id]/close": async (probe) => {
    const who = await createPayer("Avery", "Sample", { savings: 1_000_000 });
    const { certificate } = await openCertificate(who, 500_000);
    expect((await closeCertificate(who, certificate!.id, who.savings.publicId, { ...tag(probe, who), key: randomUUID() })).status).toBe(200);
    expect((await closeCertificate(who, certificate!.id, who.savings.publicId, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },

  "POST /api/v1/check-deposits/images": async (probe) => {
    const who = await createPayer();
    expect((await upload(who, "front", await photo(), tag(probe, who))).status).toBe(201);
    expect((await upload(who, "front", Buffer.from("GIF89a not an image"), tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/check-deposits": async (probe) => {
    const who = await createPayer();
    expect((await submitDeposit(who, 20000, tag(probe, who))).status).toBe(201);
    expect((await submitDeposit(who, 600_000, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "GET /api/v1/check-deposits": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, depositList, "/api/v1/check-deposits")).status).toBe(200);
  },
  "GET /api/v1/check-deposits/[id]": async (probe) => {
    const who = await createPayer();
    const { deposit } = await submitDeposit(who, 20000);
    expect((await read(probe, who, depositGet, `/api/v1/check-deposits/${deposit!.id}`, { id: deposit!.id })).status).toBe(200);
  },
  "GET /api/v1/check-deposits/[id]/images/[side]": async (probe) => {
    const who = await createPayer();
    const { deposit } = await submitDeposit(who, 20000);
    const res = await depositImage(makeRequest(`/api/v1/check-deposits/${deposit!.id}/images/front`, { jar: who.jar, ip: who.ip, ...tag(probe, who) }) as never, { params: Promise.resolve({ id: deposit!.id, side: "front" }) } as never);
    expect(res.status).toBe(200);
  },
  "GET /api/v1/check-deposits/sample": async (probe) => {
    const who = await createPayer();
    const res = await sampleRoute(makeRequest("/api/v1/check-deposits/sample?amountCents=20000&side=front", { jar: who.jar, ip: who.ip, ...tag(probe, who) }) as never, undefined as never);
    expect(res.status).toBe(200);
  },

  "POST /api/v1/disputes": async (probe) => {
    const { member, body } = await paidBill();
    expect((await submitDispute(member, body, tag(probe, member))).status).toBe(201);
    expect((await submitDispute(member, body, tag(probe, member))).status).toBe(409);
  },
  "GET /api/v1/disputes": async (probe) => {
    const who = await createPayer();
    expect((await myDisputes(who, tag(probe, who))).status).toBe(200);
  },
  "GET /api/v1/disputes/quote": async (probe) => {
    const { member, reference } = await paidBill();
    expect((await quoteDispute(member, member.checking.publicId!, reference, tag(probe, member))).status).toBe(200);
  },
  "GET /api/v1/disputes/[id]": async (probe) => {
    const { member, body } = await paidBill();
    const { data } = await submitDispute(member, body);
    expect((await myDispute(member, data.dispute.id, tag(probe, member))).status).toBe(200);
  },
  "POST /api/v1/disputes/[id]/withdraw": async (probe) => {
    const { member, body } = await paidBill();
    const { data } = await submitDispute(member, body);
    expect((await withdrawDispute(member, data.dispute.id, {}, tag(probe, member))).status).toBe(200);
    expect((await withdrawDispute(member, data.dispute.id, {}, tag(probe, member))).status).toBe(409);
  },

  "GET /api/v1/linked-accounts": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, linkedList, "/api/v1/linked-accounts")).status).toBe(200);
  },
  "GET /api/v1/linked-accounts/banks": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, bankList, "/api/v1/linked-accounts/banks")).status).toBe(200);
  },
  "POST /api/v1/linked-accounts": async (probe) => {
    const who = await createPayer();
    expect((await link(who, WORKS, {}, tag(probe, who))).status).toBe(201);
    expect((await link(who, WORKS, {}, tag(probe, who))).status).toBe(409);
  },
  "PUT /api/v1/linked-accounts/[id]": async (probe) => {
    const who = await createPayer();
    const { linked: linkedAccount } = await link(who);
    expect((await rename(who, linkedAccount.id, { nickname: "Rent" }, tag(probe, who))).status).toBe(200);
    expect((await rename(who, MADE_UP, { nickname: "Rent" }, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "DELETE /api/v1/linked-accounts/[id]": async (probe) => {
    const who = await createPayer();
    const { linked: linkedAccount } = await link(who);
    expect((await unlink(who, linkedAccount.id, tag(probe, who))).status).toBe(200);
    expect((await unlink(who, linkedAccount.id, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },

  "GET /api/v1/notifications": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, notificationList, "/api/v1/notifications")).status).toBe(200);
  },
  "GET /api/v1/notifications/unread-count": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, unreadCount, "/api/v1/notifications/unread-count")).status).toBe(200);
  },
  "GET /api/v1/notifications/[id]": async (probe) => {
    const who = await createPayer();
    const other = await createPayer("Riley", "Example");
    await payMember(other, who, 100);
    const page = (await call(notificationList, "/api/v1/notifications", { jar: who.jar, ip: who.ip })).body.data as { notifications: { id: string }[] };
    const id = page.notifications[0].id;
    expect((await read(probe, who, notificationGet, `/api/v1/notifications/${id}`, { id })).status).toBe(200);
  },
  "POST /api/v1/notifications/read": async (probe) => {
    const who = await createPayer();
    const other = await createPayer("Riley", "Example");
    await payMember(other, who, 100);
    const page = (await call(notificationList, "/api/v1/notifications", { jar: who.jar, ip: who.ip })).body.data as { notifications: { id: string }[] };
    expect((await read(probe, who, markRead, "/api/v1/notifications/read", undefined, { method: "POST", body: { ids: [page.notifications[0].id] } })).status).toBe(200);
    expect((await read(probe, who, markRead, "/api/v1/notifications/read", undefined, { method: "POST", body: { ids: [page.notifications[0].id], extra: true } })).status).toBe(400);
  },
  "POST /api/v1/notifications/read-all": async (probe) => {
    const who = await createPayer();
    const other = await createPayer("Riley", "Example");
    await payMember(other, who, 100);
    const page = (await call(notificationList, "/api/v1/notifications", { jar: who.jar, ip: who.ip })).body.data as { notifications: { id: string }[] };
    expect((await read(probe, who, readAll, "/api/v1/notifications/read-all", undefined, { method: "POST", body: { through: page.notifications[0].id } })).status).toBe(200);
    expect((await read(probe, who, readAll, "/api/v1/notifications/read-all", undefined, { method: "POST", body: { through: page.notifications[0].id, extra: true } })).status).toBe(400);
  },

  "GET /api/v1/payees": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, payeeList, "/api/v1/payees")).status).toBe(200);
  },
  "GET /api/v1/payees/billers": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, billerList, "/api/v1/payees/billers")).status).toBe(200);
  },
  "POST /api/v1/payees": async (probe) => {
    const who = await createPayer();
    expect((await addPayee(who, undefined, {}, tag(probe, who))).status).toBe(201);
    expect((await addPayee(who, undefined, {}, tag(probe, who))).status).toBe(409);
  },
  "PUT /api/v1/payees/[id]": async (probe) => {
    const who = await createPayer();
    const { payee } = await addPayee(who);
    expect((await renamePayee(who, payee.id, { nickname: "Power" }, tag(probe, who))).status).toBe(200);
    expect((await renamePayee(who, MADE_UP, { nickname: "Power" }, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "DELETE /api/v1/payees/[id]": async (probe) => {
    const who = await createPayer();
    const { payee } = await addPayee(who);
    expect((await removePayee(who, payee.id, tag(probe, who))).status).toBe(200);
    expect((await removePayee(who, payee.id, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },

  "POST /api/v1/schedules": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    expect((await createSchedule(who, ownMonthly(who, day(2)), tag(probe, who))).status).toBe(201);
    expect((await createSchedule(who, ownMonthly(who, day(2), 0), tag(probe, who))).status).toBe(400);
  },
  "GET /api/v1/schedules": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, scheduleList, "/api/v1/schedules")).status).toBe(200);
  },
  "GET /api/v1/schedules/[id]": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { body } = await createSchedule(who, ownMonthly(who, day(2)));
    const id = (body.data as { schedule: { id: string } }).schedule.id;
    expect((await read(probe, who, scheduleGet, `/api/v1/schedules/${id}`, { id })).status).toBe(200);
  },
  "POST /api/v1/schedules/[id]/change": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const id = ((await createSchedule(who, ownMonthly(who, day(2)))).body.data as { schedule: { id: string } }).schedule.id;
    expect((await changeSchedule(who, id, { amountCents: 30_00 }, tag(probe, who))).status).toBe(200);
    expect((await changeSchedule(who, MADE_UP, { amountCents: 30_00 }, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/schedules/[id]/skip": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const id = ((await createSchedule(who, ownMonthly(who, day(2)))).body.data as { schedule: { id: string } }).schedule.id;
    expect((await skipSchedule(who, id, tag(probe, who))).status).toBe(200);
    // Skipping a schedule's last date finishes it.
    const once = ((await createSchedule(who, { ...ownMonthly(who, day(2)), frequency: "once", monthDay: undefined, end: undefined })).body.data as { schedule: { id: string } }).schedule.id;
    expect((await skipSchedule(who, once, tag(probe, who))).status).toBe(200);
    expect((await skipSchedule(who, MADE_UP, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/schedules/[id]/cancel": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const id = ((await createSchedule(who, ownMonthly(who, day(2)))).body.data as { schedule: { id: string } }).schedule.id;
    expect((await cancelSchedule(who, id, tag(probe, who))).status).toBe(200);
    expect((await cancelSchedule(who, id, tag(probe, who))).status).toBe(409);
  },

  "GET /api/v1/transfers": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, transferList, "/api/v1/transfers")).status).toBe(200);
  },
  "GET /api/v1/transfers/[reference]": async (probe) => {
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { transfer } = await sendOwn(who, 1000);
    expect((await read(probe, who, transferGet, `/api/v1/transfers/${transfer!.reference}`, { reference: transfer!.reference })).status).toBe(200);
  },
  "GET /api/v1/transfers/external/schedule": async (probe) => {
    const who = await createPayer();
    expect((await read(probe, who, externalSchedule, "/api/v1/transfers/external/schedule")).status).toBe(200);
  },
  "POST /api/v1/transfers/internal": async (probe) => {
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    expect((await sendOwn(who, 1000, tag(probe, who))).status).toBe(201);
    expect((await sendOwn(who, 10_000_000, tag(probe, who))).status).toBe(422);
  },
  "POST /api/v1/transfers/recipient": async (probe) => {
    const who = await createPayer();
    const other = await createPayer("Riley", "Example");
    expect((await find(who, other.email, tag(probe, who))).status).toBe(200);
    expect((await find(who, "nobody.here@example.com", tag(probe, who))).status).toBe(404);
  },
  "POST /api/v1/transfers/member": async (probe) => {
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const other = await createPayer("Riley", "Example");
    const { found } = await find(who, other.email);
    expect((await pay(who, found.confirmation, 1000, tag(probe, who))).status).toBe(201);
    expect((await pay(who, found.confirmation, 10_000_000, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/transfers/external": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { linked: linkedAccount } = await link(who);
    expect((await submit(who, OUT, linkedAccount.id, 1000, tag(probe, who))).status).toBe(201);
    expect((await submit(who, OUT, linkedAccount.id, 10_000_000, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
  "POST /api/v1/transfers/[reference]/cancel": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { linked: linkedAccount } = await link(who);
    const { transfer } = await submit(who, OUT, linkedAccount.id, 1000);
    expect((await cancel(who, transfer!.reference, tag(probe, who))).status).toBe(200);
    expect((await cancel(who, transfer!.reference, tag(probe, who))).status).toBe(409);
    // A bill payment is cancelled by the same route.
    const { payee } = await addPayee(who);
    const bill = await payBill(who, payee.id, 1500);
    expect((await cancel(who, bill.transfer!.reference, tag(probe, who))).status).toBe(200);
  },
  "POST /api/v1/transfers/billpay": async (probe) => {
    await reach("2027-03-08", 10);
    const who = await createPayer("Avery", "Sample", { checking: 100000 });
    const { payee } = await addPayee(who);
    expect((await payBill(who, payee.id, 1000, tag(probe, who))).status).toBe(201);
    expect((await payBill(who, payee.id, 10_000_000, tag(probe, who))).status).toBeGreaterThanOrEqual(400);
  },
};
