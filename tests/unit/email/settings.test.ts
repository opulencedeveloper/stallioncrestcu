import { afterEach, describe, expect, it, vi } from "vitest";
import { emailSettingsProblem } from "@/lib/server/email/settings";
import { startServer } from "@/lib/server/utils/startup";

// SAFE-007, D48: where an email may go is decided when the server starts.
const HOSTS = ["VERCEL", "VERCEL_ENV", "NETLIFY", "RENDER", "RAILWAY_ENVIRONMENT", "FLY_APP_NAME", "DYNO", "K_SERVICE", "AWS_LAMBDA_FUNCTION_NAME", "WEBSITE_SITE_NAME", "KUBERNETES_SERVICE_HOST"];
const SECRET = "re_not-a-real-key";

function given(values: Record<string, string>) {
  for (const name of [...HOSTS, "EMAIL_TRANSPORT", "MAIL_FROM", "RESEND_API_KEY"]) vi.stubEnv(name, "");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}

describe("email settings (SAFE-007)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(["", "log", "terminal", "Terminal"])("EMAIL_TRANSPORT %j is the terminal, allowed on the laptop", (value) => {
    given({ EMAIL_TRANSPORT: value });
    expect(emailSettingsProblem()).toBeNull();
  });

  it.each(["http://localhost:3100", "http://127.0.0.1:3000", "http://127.4.5.6", "http://[::1]:3000", "https://localhost"])("the terminal is allowed at %s", (url) => {
    given({ APP_URL: url });
    expect(emailSettingsProblem()).toBeNull();
  });

  it.each(["https://stallion.example", "http://192.168.1.20:3000", "https://localhost.evil.example", "https://127.0.0.1.evil.example", "http://0.0.0.0:3000", "not a url"])(
    "the terminal is refused at %s",
    (url) => {
      given({ APP_URL: url });
      expect(emailSettingsProblem()).toContain("APP_URL");
      expect(emailSettingsProblem()).not.toContain(url);
    },
  );

  it.each(HOSTS)("the terminal is refused where %s is set, also with a localhost address", (name) => {
    given({ [name]: "1" });
    expect(emailSettingsProblem()).toContain(name);
  });

  it("NODE_ENV decides nothing: the production build also runs on the laptop", () => {
    given({ NODE_ENV: "production" });
    expect(emailSettingsProblem()).toBeNull();
    given({ NODE_ENV: "development", APP_URL: "https://stallion.example" });
    expect(emailSettingsProblem()).not.toBeNull();
  });

  it("resend needs MAIL_FROM and RESEND_API_KEY, anywhere, and then works on a host", () => {
    given({ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: SECRET });
    expect(emailSettingsProblem()).toContain("MAIL_FROM");
    given({ EMAIL_TRANSPORT: "resend", MAIL_FROM: "Stallion Crest <hello@mail.example>" });
    expect(emailSettingsProblem()).toContain("RESEND_API_KEY");
    given({ EMAIL_TRANSPORT: "resend", MAIL_FROM: "x@mail.example", RESEND_API_KEY: SECRET, VERCEL: "1", APP_URL: "https://stallion.example" });
    expect(emailSettingsProblem()).toBeNull();
  });

  it("another value is refused, without repeating it", () => {
    given({ EMAIL_TRANSPORT: "smtp-secret-value" });
    expect(emailSettingsProblem()).toContain("EMAIL_TRANSPORT");
    expect(emailSettingsProblem()).not.toContain("smtp-secret-value");
  });

  it("the server stops at startup, names the setting and prints no value", async () => {
    given({ VERCEL: "host-value", APP_URL: "https://stallion.example" });
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("stopped");
    }) as never);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(startServer()).rejects.toThrow("stopped");
    expect(exit).toHaveBeenCalledWith(1);
    const printed = JSON.stringify(error.mock.calls);
    expect(printed).toContain("EMAIL_TRANSPORT");
    expect(printed).not.toContain("host-value");
    expect(printed).not.toContain("stallion.example");
  });

  it("the server starts when the settings are fine", async () => {
    given({});
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    await startServer();
    expect(exit).not.toHaveBeenCalled();
  });
});
