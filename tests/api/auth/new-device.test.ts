import { describe, expect, it } from "vitest";
import { EmailTemplate } from "@/lib/server/demo-inbox/enum";
import { NotificationKind } from "@/lib/server/notification/enum";
import { GET as demoInbox } from "@/app/api/v1/demo-inbox/route";
import AuditLog from "@/lib/server/audit/entity";
import { AuditAction } from "@/lib/server/audit/enum";
import EmailOutbox from "@/lib/server/demo-inbox/entity";
import Device from "@/lib/server/device/entity";
import Notification from "@/lib/server/notification/entity";
import { call, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createMfaMember, enterCode, requestReset, signInWith, totpCode, WRONG_PASSWORD } from "../../support/security";

const alerts = () => Notification.find({ kind: NotificationKind.NewDevice }).lean();
const inbox = async (jar: CookieJar) => JSON.stringify((await call(demoInbox, "/api/v1/demo-inbox", { jar })).body.data);

describe("known devices and new-device alerts (MEM-008)", () => {
  it("the browser that verified the email is known: no alert there", async () => {
    const { jar, input } = await createVerifiedMember();
    expect(await Device.countDocuments()).toBe(1);
    await signInWith(input.email, input.password, jar);
    expect(await alerts()).toEqual([]);
    expect(await Device.countDocuments()).toBe(1);
  });

  it("a sign-in from an unknown browser alerts once, with label and network prefix only", async () => {
    const { input } = await createVerifiedMember();
    const jar = new CookieJar();
    await signInWith(input.email, input.password, jar, "203.0.113.77");
    await signInWith(input.email, input.password, jar, "203.0.113.77");
    const [alert, ...more] = await alerts();
    expect(more).toEqual([]);
    expect(alert.title).toBe("New sign-in from Chrome on macOS");
    expect(alert.body).toContain("203.0.113.0/24");
    const email = await EmailOutbox.findOne({ to: input.email, template: EmailTemplate.SecurityAlert }).lean();
    expect(email!.subject + email!.text).toContain("New sign-in from Chrome on macOS");
    expect(JSON.stringify([alert, email])).not.toContain("203.0.113.77");
    expect(await AuditLog.countDocuments({ action: AuditAction.NewDevice })).toBe(1);
  });

  it("the new browser never finds the alert about itself in its demo inbox", async () => {
    const { input } = await createVerifiedMember();
    const jar = new CookieJar();
    await requestReset("someone@example.com", jar); // gives this browser an inbox
    await signInWith(input.email, input.password, jar);
    expect((await EmailOutbox.findOne({ template: EmailTemplate.SecurityAlert }).lean())!.inboxTokenHash).toBeNull();
    expect(await inbox(jar)).toBe('{"messages":[]}');
  });

  it("with two-factor the browser becomes known after the code, not after the password", async () => {
    const { input, key } = await createMfaMember();
    const jar = new CookieJar();
    await signInWith(input.email, WRONG_PASSWORD, jar);
    await signInWith(input.email, input.password, jar);
    expect([await Device.countDocuments(), (await alerts()).length]).toEqual([1, 0]);
    expect((await enterCode(totpCode(key), jar)).status).toBe(200);
    expect([await Device.countDocuments(), (await alerts()).length]).toEqual([2, 1]);
  });

  it("a browser known to one member is new to another", async () => {
    const a = await createVerifiedMember();
    const b = await createVerifiedMember();
    await signInWith(b.input.email, b.input.password, a.jar);
    expect(await alerts()).toHaveLength(1);
  });

  it("stores a hash of the device cookie, never the cookie", async () => {
    const { jar } = await createVerifiedMember();
    expect(JSON.stringify(await Device.find().lean())).not.toContain(jar.get("sc_dev"));
  });
});
