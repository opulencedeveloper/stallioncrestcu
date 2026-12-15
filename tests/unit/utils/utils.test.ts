import { afterEach, describe, expect, it, vi } from "vitest";
import config from "@/lib/server/config";
import { utils } from "@/lib/server/utils";
import { password } from "@/lib/server/utils/password";
import { secretBox } from "@/lib/server/utils/secret-box";
import { token } from "@/lib/server/utils/token";
import { cookies } from "@/lib/server/utils/cookies";
import { CookieName, TokenAudience } from "@/lib/server/utils/enum";

describe("getSafeRedirectPath (no open redirects)", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/dashboard?x=1#y", "/dashboard?x=1#y"],
    ["//evil.example", "/fallback"],
    ["/\\evil.example", "/fallback"],
    ["https://evil.example", "/fallback"],
    ["/\t/evil.example", "/fallback"],
    [undefined, "/fallback"],
  ])("%s → %s", (input, expected) => {
    expect(utils.getSafeRedirectPath(input, "/fallback")).toBe(expected);
  });
});

describe("request helpers", () => {
  it("records only the network of an address", () => {
    expect(utils.ipPrefix("203.0.113.77")).toBe("203.0.113.0/24");
    expect(utils.ipPrefix("2001:db8:abcd:12::1")).toBe("2001:db8:abcd::/48");
  });
  it("labels devices from the user agent", () => {
    expect(utils.deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1")).toBe("Safari on iOS");
    expect(utils.deviceLabel("Mozilla/5.0 (Macintosh; Mac OS X 10_15_7) Chrome/160.0 Safari/537.36")).toBe("Chrome on macOS");
  });
  it("compares secrets in constant time, including different lengths", () => {
    expect(utils.safeEqual("abc", "abc")).toBe(true);
    expect(utils.safeEqual("abc", "abd")).toBe(false);
    expect(utils.safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("SEC-001: passwords use argon2id", () => {
  it("hashes with argon2id and the OWASP parameters, and verifies", async () => {
    const hash = await password.hash("correct horse battery staple");
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await password.verify("correct horse battery staple", hash)).toBe(true);
    expect(await password.verify("wrong horse battery staple", hash)).toBe(false);
  });
  it("still does the work for an unknown account (dummy hash) and answers false", async () => {
    expect(await password.verify("anything at all", undefined)).toBe(false);
  });
});

describe("secretBox (AES-256-GCM, for TOTP secrets in 1B)", () => {
  it("round-trips and refuses tampering", () => {
    const sealed = secretBox.seal("JBSWY3DPEHPK3PXP");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(secretBox.open(sealed)).toBe("JBSWY3DPEHPK3PXP");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(secretBox.open(parts.join("."))).toBeNull();
  });
});

describe("access tokens", () => {
  it("are 10-minute HS256 JWTs bound to one audience", async () => {
    const jwt = await token.createAccessToken(TokenAudience.MemberAccess, { subjectId: "s1", sessionId: "sid1", role: "member" });
    expect(await token.verifyAccessToken(TokenAudience.MemberAccess, jwt)).toEqual({ subjectId: "s1", sessionId: "sid1", role: "member" });
    // A member token is never a staff token (D6).
    expect(await token.verifyAccessToken(TokenAudience.StaffAccess, jwt)).toBeNull();
    const payload = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
    expect(payload.exp - payload.iat).toBe(600);
    expect(await token.verifyAccessToken(TokenAudience.MemberAccess, `${jwt}x`)).toBeNull();
  });
});

describe("SEC-002: cookie names and flags", () => {
  afterEach(() => void vi.restoreAllMocks());
  it.each(["https://demo.example", "http://demo.example", "https://localhost"])("on %s every cookie is Secure, strict and prefixed, and only the CSRF token is readable", (url) => {
    vi.spyOn(config.app, "url", "get").mockReturnValue(url);
    for (const name of Object.values(CookieName)) {
      expect(cookies.options(name, 60), name).toMatchObject({ secure: true, sameSite: "strict", httpOnly: name !== CookieName.Csrf });
      expect(cookies.name(name)).toMatch([CookieName.MemberRefresh, CookieName.StaffRefresh].includes(name) ? /^__Secure-/ : /^__Host-/);
    }
  });
  it("drops Secure only on http://localhost, where browsers refuse it", () => {
    vi.spyOn(config.app, "url", "get").mockReturnValue("http://localhost:3000");
    expect(cookies.options(CookieName.MemberAccess, 60)).toMatchObject({ secure: false, httpOnly: true, sameSite: "strict" });
  });
});
