import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
import { APP_URL, CookieJar } from "../../support/http";
import { createVerifiedMember } from "../../support/members";
import { createMfaMember, createSignedInStaff, createStaff, signInWith, staffSignInWith } from "../../support/security";

// Where a page request ends up: the redirect's path, or "stays".
async function visit(path: string, jar = new CookieJar()) {
  const res = await proxy(new NextRequest(new URL(path, APP_URL), { headers: { cookie: jar.header() } }));
  const location = res.headers.get("location");
  expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  if (!location) return "stays";
  const url = new URL(location);
  return url.pathname + url.search;
}

describe("page guards (src/proxy.ts)", () => {
  it("signed out: member pages go to sign-in and come back, staff pages to the staff sign-in", async () => {
    expect(await visit("/dashboard")).toBe("/sign-in?redirectTo=%2Fdashboard");
    expect(await visit("/security?a=1")).toBe("/sign-in?redirectTo=%2Fsecurity%3Fa%3D1");
    for (const path of ["/staff", "/staff/anything", "/staff/mfa", "/staff/setup-mfa"]) expect(await visit(path), path).toBe("/staff/sign-in");
    expect(await visit("/mfa")).toBe("/sign-in");
    for (const path of ["/staff/sign-in", "/sign-in", "/forgot-password", "/reset-password", "/staffing"]) expect(await visit(path), path).toBe("stays");
  });

  it("a member opening /staff goes to the staff sign-in; staff opening /dashboard to the member one", async () => {
    const { jar: member } = await createVerifiedMember();
    expect(await visit("/staff", member)).toBe("/staff/sign-in");
    expect(await visit("/staff/sign-in", member)).toBe("stays");
    expect(await visit("/security", member)).toBe("stays");
    expect(await visit("/sign-in", member)).toBe("/dashboard");
    const { jar: staff } = await createSignedInStaff();
    expect(await visit("/staff", staff)).toBe("stays");
    expect(await visit("/staff/sign-in", staff)).toBe("/staff");
    for (const path of ["/dashboard", "/security"]) expect(await visit(path, staff)).toContain("/sign-in?redirectTo=");
    expect(await visit("/sign-in", staff)).toBe("stays");
  });

  it("the code step opens only after the password, each one its own", async () => {
    const { input } = await createMfaMember();
    const member = new CookieJar();
    await signInWith(input.email, input.password, member);
    expect(await visit("/mfa", member)).toBe("stays");
    for (const path of ["/staff", "/staff/mfa", "/staff/setup-mfa"]) expect(await visit(path, member), path).toBe("/staff/sign-in");
    expect(await visit("/dashboard", member)).toContain("/sign-in");

    const staff = new CookieJar();
    await staffSignInWith((await createStaff()).email, undefined, staff);
    expect(await visit("/staff/setup-mfa", staff)).toBe("stays");
    expect(await visit("/staff/mfa", staff)).toBe("/staff/sign-in");
    expect(await visit("/staff", staff)).toBe("/staff/sign-in");
    expect(await visit("/mfa", staff)).toBe("/sign-in");
  });

  it("a forged or foreign token in the right cookie opens nothing", async () => {
    const { jar: member } = await createVerifiedMember();
    const jar = new CookieJar();
    for (const name of ["sc_staff_at", "sc_staff_mfa", "sc_staff_setup"]) jar.set(name, member.get("sc_at")!);
    for (const path of ["/staff", "/staff/mfa", "/staff/setup-mfa"]) expect(await visit(path, jar), path).toBe("/staff/sign-in");
  });
});
