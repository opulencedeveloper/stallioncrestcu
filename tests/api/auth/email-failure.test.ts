import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { POST as resendCode } from "@/app/api/v1/auth/resend-code/route";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import { POST as signUp } from "@/app/api/v1/auth/sign-up/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import config from "@/lib/server/config";
import EmailOutbox from "@/lib/server/email/entity";
import { EmailResult, EmailTemplate } from "@/lib/server/email/enum";
import { call } from "../../support/http";
import { application, createVerifiedMember, latestCode } from "../../support/members";
import { post, requestReset } from "../../support/security";

// When an email can't be sent (D48): sign-up says so and offers to send it
// again; a password reset never does, because that would show who is a member.
const failNext = () => mongoose.connection.db!.collection(config.email.practiceFaults).insertOne({});
const apply = (email: string) => call(signUp, "/api/v1/auth/sign-up", post(application({ email })));
const NOT_SENT = "We couldn't send the email with your code. Send it again in a moment.";

describe("sending fails (D48)", () => {
  it("sign-up says so, the same for a new address and a member's, and sending again works at once", async () => {
    const { input } = await createVerifiedMember();
    const fresh = "new.applicant@example.com";
    const answers = [];
    for (const email of [fresh, input.email]) {
      await failNext();
      const { res, status, body } = await apply(email);
      answers.push({ status, body: { ...body, data: { ...(body.data as object), email: "" } }, headers: [...res.headers.keys()].sort() });
    }
    expect(answers[0]).toMatchObject({ status: 201, body: { message: "success", description: NOT_SENT, data: { isEmailSent: false, resendAvailableInSeconds: 0 } } });
    expect(answers[1]).toEqual(answers[0]);

    await call(resendCode, "/api/v1/auth/resend-code", post({ email: fresh }));
    const verified = await call(verifyEmail, "/api/v1/auth/verify-email", post({ email: fresh, code: await latestCode(fresh) }));
    expect(verified.status).toBe(200);
    // The member's notice isn't lost for a minute either.
    expect((await apply(input.email)).body.data).toMatchObject({ isEmailSent: true });
    expect(await EmailOutbox.countDocuments({ recipient: input.email, template: EmailTemplate.ExistingMembership, result: EmailResult.Kept })).toBe(1);
  });

  it("signing in before verifying says so too, to someone who knows the password", async () => {
    const input = application();
    await failNext();
    await call(signUp, "/api/v1/auth/sign-up", post(input));
    await failNext();
    const { body } = await call(signIn, "/api/v1/auth/sign-in", post({ email: input.email, password: input.password }));
    expect(body).toMatchObject({ message: "verify_email", description: NOT_SENT, data: { isEmailSent: false, resendAvailableInSeconds: 0 } });
  });

  it("a password reset and sending a code again never say so, for anyone", async () => {
    const { input } = await createVerifiedMember();
    const ask = async (email: string) => {
      const { res, status, body } = await requestReset(email);
      return { status, body, headers: [...res.headers.keys()].sort() };
    };
    const unknown = await ask("nobody@example.com");
    await failNext();
    expect(await ask(input.email)).toEqual(unknown);
    expect(await EmailOutbox.countDocuments({ template: EmailTemplate.PasswordResetCode, result: EmailResult.NotSent })).toBe(1);

    const pending = "waiting@example.com";
    await failNext();
    await apply(pending);
    await failNext();
    const failed = await call(resendCode, "/api/v1/auth/resend-code", post({ email: pending }));
    const nobody = await call(resendCode, "/api/v1/auth/resend-code", post({ email: "nobody.else@example.com" }));
    expect([failed.status, failed.body]).toEqual([nobody.status, nobody.body]);
  });
});
