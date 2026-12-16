import crypto from "node:crypto";
import mongoose from "mongoose";
import { after, NextRequest, NextResponse } from "next/server";
import config from "../config";
import { MessageResponse } from "./enum";
import { CustomHttpResponse, Handler } from "./interface";
import { logger } from "./logger";
import { requestContext } from "./request-context";

class Utils {
  public customResponse<T>({ status, message, description, data }: CustomHttpResponse<T>) {
    return NextResponse.json(
      { message, description, data },
      // API answers are per user and never cached by browsers or proxies.
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }

  // One answer for "doesn't exist", "isn't yours" and "malformed id", so an
  // id never shows whether something exists (SEC-009).
  public notFound() {
    return this.customResponse({ status: 404, message: MessageResponse.Error, description: "We couldn't find that.", data: null });
  }

  // Wraps every route: runs it inside the request context (id, address,
  // user agent for logs and audit), turns unexpected errors into a plain
  // 500 or 503, and never sends a stack or detail to the client.
  public withErrorHandling<C>(handler: Handler<C>) {
    return async (req: NextRequest, context: C) => {
      const ctx = {
        requestId: this.requestId(req),
        ip: this.clientAddress(req),
        userAgent: (req.headers.get("user-agent") ?? "").slice(0, 512),
      };
      return requestContext.run(ctx, async () => {
        try {
          return await handler(req, context);
        } catch (error) {
          // Next.js control-flow signals are not failures. Loaded here only:
          // it needs the browser half of React, which scripts (jobs:run)
          // don't have.
          const { unstable_rethrow } = await import("next/navigation");
          unstable_rethrow(error);

          logger.error("Unhandled route error", error, {
            method: req.method,
            path: req.nextUrl.pathname,
          });

          if (this.isDatabaseUnreachable(error)) {
            return this.customResponse({
              status: 503,
              message: MessageResponse.Error,
              description: "We're having trouble connecting right now. Please try again in a moment.",
              data: null,
            });
          }

          return this.customResponse({
            status: 500,
            message: MessageResponse.Error,
            description: "Internal server error",
            data: null,
          });
        }
      });
    };
  }

  // Work that only a real account causes (a lock notice, a reset code) runs
  // once the answer is on its way, so a known email never answers slower
  // than an unknown one (D30). Outside Next.js (tests call route handlers
  // directly) it simply runs before the answer.
  public async afterResponse(work: () => Promise<void>) {
    const context = requestContext.get();
    const run = async () => {
      try {
        await (context ? requestContext.run(context, work) : work());
      } catch (error) {
        logger.error("Work after the response failed", error);
      }
    };
    try {
      after(run);
    } catch {
      await run();
    }
  }

  // Set by src/proxy.ts on every request; generated here when a route is
  // called without it (tests call route handlers directly).
  private requestId(req: NextRequest) {
    const fromProxy = req.headers.get(config.security.requestIdHeader);
    return fromProxy && /^[A-Za-z0-9-]{8,64}$/.test(fromProxy) ? fromProxy : crypto.randomUUID();
  }

  private isDatabaseUnreachable(error: unknown) {
    return (
      error instanceof mongoose.mongo.MongoNetworkError ||
      error instanceof mongoose.mongo.MongoServerSelectionError ||
      error instanceof mongoose.Error.MongooseServerSelectionError
    );
  }

  // Malformed or oversized JSON becomes null, so the validator answers 400
  // ("Request body must be a JSON object") instead of a 500.
  public async parseJsonBody(req: NextRequest): Promise<unknown> {
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > config.security.maxJsonBodyBytes) return null;
    const text = await req.text().catch(() => "");
    if (!text || text.length > config.security.maxJsonBodyBytes) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  // For routes that take no fields (sign-out, refresh): an empty body is
  // read as {}, so the validator still rejects any field that is sent.
  public async parseOptionalJsonBody(req: NextRequest): Promise<unknown> {
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > config.security.maxJsonBodyBytes) return null;
    const text = await req.text().catch(() => "");
    if (!text.trim()) return {};
    if (text.length > config.security.maxJsonBodyBytes) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  // Only same-origin relative paths: blocks open redirects such as
  // "//evil.com" or "/\evil.com", which browsers treat as absolute URLs.
  public getSafeRedirectPath(path: string | null | undefined, fallback = "/") {
    if (!path || !path.startsWith("/") || /[\u0000-\u001F\u007F\\]/.test(path)) return fallback;
    const base = new URL("https://app.invalid");
    const resolved = new URL(path, base);
    if (resolved.origin !== base.origin) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  }

  // The address the request came from. Hosting proxies append it to
  // X-Forwarded-For, so the last entry is the one they saw; earlier entries
  // come from the client and can't be trusted.
  public clientAddress(req: NextRequest): string {
    const forwarded = req.headers
      .get("x-forwarded-for")
      ?.split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    return forwarded?.at(-1) ?? req.headers.get("x-real-ip") ?? "unknown";
  }

  // Sessions record only the network, not the full address: /24 for IPv4,
  // /48 for IPv6.
  public ipPrefix(ip: string) {
    if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return `${ip.split(".").slice(0, 3).join(".")}.0/24`;
    if (ip.includes(":")) return `${ip.split(":").slice(0, 3).join(":")}::/48`;
    return "unknown";
  }

  public sha256(value: string) {
    return crypto.createHash("sha256").update(value).digest("hex");
  }

  public randomToken(bytes: number) {
    return crypto.randomBytes(bytes).toString("base64url");
  }

  // Constant-time comparison of two strings of any length.
  public safeEqual(a: string, b: string) {
    const left = Buffer.from(this.sha256(a), "hex");
    const right = Buffer.from(this.sha256(b), "hex");
    return crypto.timingSafeEqual(left, right) && a.length === b.length;
  }

  // "Chrome on macOS": a readable label for a session, from the user agent.
  public deviceLabel(userAgent: string) {
    const browser = /Edg\//.test(userAgent)
      ? "Edge"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : "Browser";
    const os = /iPhone|iPad/.test(userAgent)
      ? "iOS"
      : /Android/.test(userAgent)
        ? "Android"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Windows/.test(userAgent)
            ? "Windows"
            : /Linux/.test(userAgent)
              ? "Linux"
              : "unknown system";
    return `${browser} on ${os}`;
  }
}

export const utils = new Utils();
