import { describe, expect, it } from "vitest";
import { GET as getStatement } from "@/app/api/v1/accounts/[id]/statements/[period]/route";
import { closeCertificate, openCertificate, runCertificateJobs } from "../../support/certificates";
import { goTo } from "../../support/external";
import { call } from "../../support/http";
import { createPayer } from "../../support/transfers";

// design.md (Phase 5B): "Statements of a certificate say its interest like
// savings": what each month earned and when it was paid, also the final
// posting of the month it closed (D62). Found while writing the 5B
// walkthrough: only savings statements carried it.
describe("a certificate's statements (ACC-002, ACC-006)", () => {
  it("say what each month earned and when it was paid, the month it closed too (E16)", async () => {
    await goTo("2027-03-15", 10);
    const payer = await createPayer("Avery", "Sample", { savings: 20_000_00 });
    const { certificate } = await openCertificate(payer, 10_000_00, { action: "renew" });
    const id = certificate!.id;
    for (const date of ["2027-04-01", "2027-05-01", "2027-06-01"]) {
      await goTo(date, 3);
      await runCertificateJobs();
    }
    await goTo("2027-06-10", 11);
    expect((await closeCertificate(payer, id, payer.savings.publicId)).status).toBe(200);
    await goTo("2027-07-01", 3);
    await runCertificateJobs();

    const statement = async (period: string) => {
      const { status, body } = await call(getStatement, "/api/v1/accounts/x/statements/y", { jar: payer.jar, ip: payer.ip, params: { id, period } });
      expect(status, period).toBe(200);
      return body.data as { interest: unknown; fee: unknown; closingBalanceCents: number };
    };
    expect((await statement("2027-03")).interest).toEqual({ earnedCents: 1_630, paidOn: "2027-04-01", isPending: false });
    expect((await statement("2027-05")).interest).toEqual({ earnedCents: 2_986, paidOn: "2027-06-01", isPending: false });
    const june = await statement("2027-06");
    expect(june.interest).toEqual({ earnedCents: 870, paidOn: "2027-06-10", isPending: false });
    expect(june.fee).toBeNull();
    expect(june.closingBalanceCents).toBe(0);
  });
});
