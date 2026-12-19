import { NextRequest } from "next/server";

// Calls route handlers directly, like a browser on our own site would:
// same Origin, Sec-Fetch-Site same-origin, the CSRF cookie and header, and
// whatever cookies earlier responses set (a small cookie jar).

export const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

export class CookieJar {
  private readonly cookies = new Map<string, string>();

  set(name: string, value: string) {
    this.cookies.set(name, value);
  }

  get(name: string) {
    return this.cookies.get(name);
  }

  delete(name: string) {
    this.cookies.delete(name);
  }

  // Applies every Set-Cookie of a response (an empty value or Max-Age=0 removes).
  absorb(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(";");
      const index = pair.indexOf("=");
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      const expired = attributes.some((attr) => /^\s*max-age=0\s*$/i.test(attr)) || value === "";
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header() {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

export interface CallOptions {
  method?: string;
  body?: unknown;
  rawBody?: string;
  // Bytes as they are (a photo of a check).
  binaryBody?: Uint8Array;
  jar?: CookieJar;
  ip?: string;
  csrf?: "valid" | "missing" | "wrong";
  origin?: string | null;
  headers?: Record<string, string>;
  // Dynamic route segments, e.g. { id: "…" }.
  params?: Record<string, string>;
}

let csrfCounter = 0;

export function makeRequest(path: string, { method = "GET", body, rawBody, binaryBody, jar, ip = "198.51.100.10", csrf = "valid", origin = APP_URL, headers = {} }: CallOptions = {}) {
  const requestHeaders = new Headers({ "user-agent": "Mozilla/5.0 (Macintosh; Mac OS X 10_15_7) Chrome/160.0 Safari/537.36", "x-forwarded-for": ip, ...headers });
  if (origin) requestHeaders.set("origin", origin);
  if (!requestHeaders.has("sec-fetch-site")) requestHeaders.set("sec-fetch-site", origin && origin !== APP_URL ? "cross-site" : "same-origin");
  if (method !== "GET") {
    const token = jar?.get("sc_csrf") ?? `csrf-test-token-${++csrfCounter}-abcdefghijklmnop`;
    jar?.set("sc_csrf", token);
    if (csrf === "valid") requestHeaders.set("x-csrf-token", token);
    if (csrf === "wrong") requestHeaders.set("x-csrf-token", `${token}-wrong`);
    if (!jar) requestHeaders.set("cookie", `sc_csrf=${token}`);
  }
  if (jar && jar.header()) requestHeaders.set("cookie", jar.header());
  if (binaryBody) {
    if (!requestHeaders.has("content-type")) requestHeaders.set("content-type", "application/octet-stream");
    return new NextRequest(new URL(path, APP_URL), { method, headers: requestHeaders, body: binaryBody as BodyInit });
  }
  const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
  if (payload !== undefined) requestHeaders.set("content-type", "application/json");
  return new NextRequest(new URL(path, APP_URL), { method, headers: requestHeaders, body: payload });
}

type RouteHandler = (req: NextRequest, context: never) => Promise<Response>;

// Calls a route handler and absorbs the cookies it sets into the jar.
export async function call(handler: RouteHandler, path: string, options: CallOptions = {}) {
  const context = options.params && { params: Promise.resolve(options.params) };
  const res = await handler(makeRequest(path, options), context as never);
  options.jar?.absorb(res);
  const json = (await res.json().catch(() => null)) as { message: string; description: string; data: unknown } | null;
  return { res, status: res.status, body: json! };
}
