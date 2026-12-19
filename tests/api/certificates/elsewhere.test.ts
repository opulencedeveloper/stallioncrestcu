import { describe, expect, it } from "vitest";
import { Schedule } from "@/lib/server/schedule/entity";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { clock } from "@/lib/server/clock/service";
import { openCertificate } from "../../support/certificates";
import { IN, link, OUT, submit } from "../../support/external";
import { moneyState } from "../../support/ledger";
import { addPayee, payBill } from "../../support/payees";
import { createSchedule, ownMonthly } from "../../support/schedules";
import { createPayer, payLongAgo, pay, find, protect, sendOwn } from "../../support/transfers";

const CERTIFICATE_NOT_ALLOWED = ["422", "certificate_not_allowed"];
const answerOf = (answer: { status: number; body: { data: unknown } }) => [String(answer.status), (answer.body?.data as { reason?: string } | null)?.reason];

// A certificate takes part in no other money movement (D60): every route
// that names an account refuses one, and moves nothing.
describe("a certificate is never the source or destination of any other money movement (ACC-002)", () => {
  it("own transfers, payments to members, other banks, bill pay, schedules and overdraft protection all refuse it", async () => {
    const payer = await createPayer("Avery", "Sample", { checking: 5_000_00, savings: 5_000_00 });
    const riley = await createPayer("Riley", "Example");
    await payLongAgo(payer, riley);
    const certificate = (await openCertificate(payer, 1_000_00, { action: "renew" })).certificate!.id;
    const linked = (await link(payer)).linked.id;
    const payee = (await addPayee(payer)).payee.id;
    const { found } = await find(payer, riley.email);
    const tomorrow = calendarDate.addDays(calendarDate.of(clock.now()), 1);
    const before = await moneyState();

    expect(answerOf(await sendOwn(payer, 100, { from: certificate }))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect(answerOf(await sendOwn(payer, 100, { to: certificate }))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect(answerOf(await pay(payer, found.confirmation, 100, { from: certificate }))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect(answerOf(await submit(payer, OUT, linked, 100, { from: certificate }))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect(answerOf(await submit(payer, IN, linked, 100, { from: certificate }))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect(answerOf(await payBill(payer, payee, 100, { from: certificate }))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect(answerOf(await createSchedule(payer, ownMonthly(payer, tomorrow, 100, { fromAccountId: certificate })))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect(answerOf(await createSchedule(payer, ownMonthly(payer, tomorrow, 100, { toAccountId: certificate })))).toEqual(CERTIFICATE_NOT_ALLOWED);
    expect((await protect(payer, true, { id: certificate })).status).toBe(404);

    expect(await moneyState()).toEqual({ ...before, audits: expect.any(Number) });
    expect(await Schedule.countDocuments()).toBe(0);
  });
});
