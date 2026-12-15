# CONVENTIONS.md: Stallion Crest CU

How code is written in this repo. It is mapped from the owner's reference project **conversion-tool** (`/Users/opulencedeveloper/Desktop/opulence_works/personal/my_software/conversion-tool/`, read only). Paths below that start with `conversion-tool/` point into that project; paths without a prefix are where the same thing goes in this repo.

**Precedence:** the demo safeguards, MONEY RULES and SECURITY in [PROJECT_SPEC.md](PROJECT_SPEC.md) win over this file. This file wins over habits. Where conversion-tool conflicts with the spec, the conflict is listed in [§17 Conflicts](#17-conflicts-with-the-spec) with a compliant choice marked **proposed**, waiting for the owner's approval.

Labels used below:
- **(from conversion-tool)**: copy this pattern as is.
- **(proposed)**: conversion-tool doesn't cover it, or conflicts with the spec. This is my suggestion in its style, and it needs the owner's approval.

---

## 1. Folder structure (from conversion-tool, extended)

```
src/
  app/                          # Next.js App Router: pages, layouts, route handlers only
    (landing)/                  # public pages: page.tsx, layout.tsx
    (auth)/                     # sign-in, sign-up, verify-email, forgot-password, reset-password, mfa
    (dashboard)/                # signed-in member pages
    staff/                      # staff console (proposed: a plain segment, so URLs are /staff/...)
    api/v1/<resource>/.../route.ts   # route handlers (thin)
    layout.tsx  robots.ts  manifest.ts  globals.css
  proxy.ts                      # Next 16 "proxy" (was middleware): headers, CSRF origin check, page guards
  components/
    <area>/<feature>/Component.tsx  # e.g. components/dashboard/dashboard/Sidebar.tsx
    layout/<area>/               # Header, Footer, AuthHeader...
    shared/                      # Button, Modal, ClientProvider, RequestErrorModal...
  hooks/                         # useHttp.ts, useConversions.ts... (client hooks)
  lib/
    axios.ts                     # the one axios instance
    server/                      # everything server-only
      config/index.ts            # all config + env access
      <module>/                  # one folder per domain module (singular): user, auth, conversion...
        controller.ts  service.ts  entity.ts  validator.ts  interface.ts  enum.ts  error.ts
      utils/                     # cross-cutting: index.ts (utils), auth.ts, db.ts, logger.ts,
                                 # rate-limiter.ts, validator.ts, email.ts, secret-box.ts, enum.ts, interface.ts
  constants/<area>.ts            # client constants: API paths, routes, rules (UPPER_SNAKE `as const`)
  resources/<area>.ts            # all user-facing copy (text) for the client
  store/redux/                   # Redux Toolkit store + slices
  types/<area>.d.ts              # client-side types and component props
  utils/                         # client helpers + client enums (src/utils/enum.ts)
  theme/                         # (proposed) MUI theme: tokens.ts, theme.ts, components.ts
scripts/                         # one-off scripts run with tsx (seed, ledger verify)
tests/                           # (proposed) see §16
```

Where each kind of thing lives:

| Kind | Location | conversion-tool example |
|---|---|---|
| Pages | `src/app/(group)/<route>/page.tsx` | `src/app/(auth)/sign-in/page.tsx` |
| Route handlers | `src/app/api/v1/<resource>/route.ts` | `src/app/api/v1/auth/login/route.ts` |
| Components | `src/components/<area>/<feature>/` | `src/components/auth/AuthForm.tsx` |
| Hooks | `src/hooks/useX.ts` | `src/hooks/useHttp.ts` |
| Server modules | `src/lib/server/<module>/` | `src/lib/server/user/` |
| Models (Mongoose) | `src/lib/server/<module>/entity.ts` | `src/lib/server/user/entity.ts` |
| Services | `src/lib/server/<module>/service.ts` | `src/lib/server/user/service.ts` |
| Controllers | `src/lib/server/<module>/controller.ts` | `src/lib/server/auth/controller.ts` |
| Validators | `src/lib/server/<module>/validator.ts` | `src/lib/server/auth/validator.ts` |
| Server types | `src/lib/server/<module>/interface.ts` | `src/lib/server/user/interface.ts` |
| Server enums | `src/lib/server/<module>/enum.ts`, shared ones in `utils/enum.ts` | `src/lib/server/auth/enum.ts` |
| Domain errors | `src/lib/server/<module>/error.ts` | `src/lib/server/conversion/error.ts` |
| Server utils | `src/lib/server/utils/` | `src/lib/server/utils/rate-limiter.ts` |
| Client constants | `src/constants/<area>.ts` | `src/constants/auth.ts` |
| Client enums | `src/utils/enum.ts` (mirrors of server enums) | `src/utils/enum.ts` |
| Client types | `src/types/<area>.d.ts` | `src/types/auth.d.ts` |
| Text / copy | `src/resources/<area>.ts` | `src/resources/auth.ts` |
| Redux | `src/store/redux/<name>-slice/index.ts` | `src/store/redux/request-errors-slice/index.ts` |

Bank modules **(proposed)** in `src/lib/server/`: `auth`, `member` (conversion-tool's `user`), `staff`, `session`, `device`, `lockout`, `pending-sign-in`, `mfa`, `account`, `ledger`, `hold`, `idempotency`, `transfer`, `payee`, `schedule`, `check-deposit`, `card`, `interest`, `fee`, `notification`, `dispute`, `reversal`, `audit`, `job`, `statement`, `calendar` (business days).

## 2. Server layering (from conversion-tool)

**route handler → validator → controller → service → entity (model).** No repository layer.

1. **Route handler** (`route.ts`): thin. In this order: rate limit → session/role check → validate body/query/params → `connectDB()` → call one controller method. Wrapped in `utils.withErrorHandling`.
2. **Validator**: class extending `BaseValidator`, Joi schemas as private fields, one public `validateX(data: unknown)` per input. Returns `{ valid: true, value }` or `{ valid: false, response }`.
3. **Controller**: class, exported as a singleton. Business flow and HTTP responses (`utils.customResponse`). Calls services. Never touches models directly.
4. **Service**: class singleton. All database access (Mongoose queries), small and focused methods. Returns documents or plain data, never responses.
5. **Entity**: Mongoose schema + model, default export.

Route handler, `conversion-tool/src/app/api/v1/auth/login/route.ts`:

```ts
async function handler(req: NextRequest) {
  const limit = rateLimiter.byClient(req, RateLimitBucket.Login);
  if (!limit.valid) return limit.response;

  const validation = authValidator.validateLogin(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  await connectDB();

  return authController.login(validation.value);
}

export const POST = utils.withErrorHandling(handler);
```

Dynamic params use Next's generated `RouteContext` type, `conversion-tool/src/app/api/v1/conversions/[id]/route.ts`:

```ts
async function getHandler(req: NextRequest, { params }: RouteContext<"/api/v1/conversions/[id]">) {
  const session = await auth.requireSession(req);
  if (!session.valid) return session.response;
  const validation = conversionValidator.validateConversionParams(await params);
  if (!validation.valid) return validation.response;
  await connectDB();
  return conversionController.get(session.value.userId, validation.value);
}
```

Controller and service singletons:

```ts
class UserController {
  public async getProfile(userId: string) {
    const user = await userService.getUserById(userId);
    return utils.customResponse({ status: 200, message: MessageResponse.Success,
      description: "Profile found.", data: this.toProfileDto(user) });
  }
  private toProfileDto(user: UserDocument): IUserProfileDto { /* ... */ }
}
export const userController = new UserController();
```

Every check that can fail returns the same `{ valid, response }` shape (validation, session, rate limit), so route handlers read as a list of guards.

Imports inside `lib/server` are **relative** (`../utils`, `./service`); everywhere else uses the `@/` alias.

**(proposed) for money:** a controller that moves money calls one `ledgerService.post(...)` (or a service built on it) inside `db.withTransaction(...)`. Money logic lives only in services under `ledger`/`transfer`. No controller ever writes a balance.

## 3. Naming (from conversion-tool)

| Thing | Rule | Example |
|---|---|---|
| Server module folders | singular, kebab-case | `user/`, `check-deposit/` |
| Server files | role name | `controller.ts`, `service.ts`, `entity.ts` |
| Utility files | kebab-case | `rate-limiter.ts`, `secret-box.ts` |
| Classes | PascalCase + role | `AuthController`, `UserService`, `AuthValidator` |
| Singleton exports | camelCase of class | `authController`, `userService`, `rateLimiter` |
| Model | PascalCase default export | `export default User` |
| Server interfaces | `I` prefix | `IUser`, `IRegisterInput`, `IEmailVerification` |
| Hydrated doc type | `XDocument` | `UserDocument = HydratedDocument<IUser>` |
| API output shapes | `I...Dto` | `IUserProfileDto` |
| Client types | no prefix, PascalCase | `PendingVerification`, `AuthFormProps` |
| Component files | PascalCase `.tsx`, default export | `AuthForm.tsx` |
| Hooks | `useX.ts`, named export | `export const useHttp = () => {}` |
| Constants | UPPER_SNAKE objects `as const` | `AUTH_API`, `AUTH_RULES` |
| Resources (copy) | camelCase objects | `authFormContent`, `otpFormContent` |
| Enum members | PascalCase; values lowercase strings | `SignIn = "sign-in"` |
| Comments | explain *why*, in plain sentences, above the code | see any service in conversion-tool |

Money **(proposed)**: every integer-cents field or variable ends in `Cents` (`amountCents`, `balanceCents`). Never a bare `amount`.

## 4. Enums vs string unions (from conversion-tool)

TypeScript **string enums** for any closed set of values. Server enums in the module's `enum.ts`; the client keeps its own copy in `src/utils/enum.ts` with a comment saying what it mirrors (the client never imports server code).

```ts
// conversion-tool/src/utils/enum.ts
// Mirrors ConversionStatus in src/lib/server/conversion/enum.ts.
export enum ConversionStatus { Queued = "queued", Capturing = "capturing", Ready = "ready", Failed = "failed" }
```

Mongoose fields use `enum: Object.values(X)`. Joi uses `Joi.string().valid(...Object.values(X))`. String unions are used only for small type-level things (`"hours" as const`).

## 5. Validation (from conversion-tool, one change)

**Joi**, in `src/lib/server/<module>/validator.ts`, class extending `BaseValidator` from `src/lib/server/utils/validator.ts`. Custom messages per field, reusable field schemas as private fields:

```ts
class AuthValidator extends BaseValidator {
  private emailField = Joi.string().trim().lowercase().email().max(254).required().messages({
    "string.email": "Please enter a valid email address", /* ... */ });
  private loginSchema = Joi.object<ILoginInput>({ email: this.emailField, password: Joi.string().max(128).required() });
  validateLogin(data: unknown) { return this.validate(this.loginSchema, data); }
}
export const authValidator = new AuthValidator();
```

`BaseValidator.validate` answers 400 with `description` = first message and `data` = `[{ field, message }]`.

**Change (required by SECURITY, proposed implementation):** conversion-tool validates with `stripUnknown: true` (unknown fields silently dropped). The spec says unknown fields are **rejected**. Our `BaseValidator` uses `{ abortEarly: false, allowUnknown: false, stripUnknown: false, convert: true }`, so an unknown field gives a 400 (`"x" is not allowed`). Values the client must not send (e.g. `confirmPassword`) still use `.strip()` after validation.

Also **(proposed)**, against operator injection: every query value goes through a Joi type first; `mongoose.set("sanitizeFilter", true)` and `mongoose.set("strictQuery", true)` globally in `db.ts`; ids validated as 24-hex ObjectIds (or our public id pattern) before use; no user object is ever passed straight into a query.

Money inputs **(proposed)**: amounts cross the API as integer cents: `Joi.number().integer().min(1).max(config.limits...)`. The UI turns "12.34" into 1234 with string parsing (`src/utils/money.ts`), never `parseFloat * 100`.

## 6. Error handling and response shape (from conversion-tool)

Every API response is:

```ts
// conversion-tool/src/lib/server/utils/interface.ts
export interface CustomHttpResponse<T = unknown> {
  status: number; message: MessageResponse; description: string; data: T;
}
// body sent: { message: "success" | "error" | ..., description: "Human sentence.", data }
```

- `utils.customResponse({ status, message, description, data })` builds every response.
- `utils.withErrorHandling(handler)` wraps every route: calls `unstable_rethrow`, logs, returns 503 if MongoDB is unreachable, otherwise 500 `"Internal server error"`. No stack or detail ever goes to the client.
- Expected failures are answered by the controller with a status and a plain sentence. Domain errors are classes with a code enum (`conversion-tool/src/lib/server/conversion/error.ts`):

```ts
export class ConversionError extends Error {
  constructor(public readonly code: ConversionErrorCode, message: string) { super(message); this.name = "ConversionError"; }
}
```

- Messages that could reveal whether an account exists are identical for every case (see `authController.login`, `verifyEmail`): kept and required here.
- `MessageResponse` has extra values for flows (`VerifyEmail`); **(proposed)** add `MfaRequired`.

**(proposed)** `LedgerError` with `LedgerErrorCode` (`InsufficientFunds`, `LimitExceeded`, `AccountFrozen`, `VersionConflict`, `IdempotencyMismatch`...), mapped to 409/422 by the controller. Machine-readable codes go in `data.code` when the client must branch on them; the shape doesn't change.

## 7. Config and env access (from conversion-tool)

One object, `src/lib/server/config/index.ts`, starting with `import "server-only"`. Env vars are read **only** here, lazily through getters, so `next build` doesn't need runtime env:

```ts
function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}
const config = {
  isProduction: process.env.NODE_ENV === "production",
  db: { get uri() { return requireEnv("MONGODB_URI"); } },
  jwt: { get secret() { /* min 32 chars */ }, expiresInSeconds: 60 * 60 * 24 * 7 },
  security: { rateLimits: { login: { limit: 10, windowMs: 15 * 60_000 } /* ... */ } },
};
export default config;
```

All tunables (limits, timeouts, rate-limit windows, cookie prefix, headers) are plain values in `config`, with a comment saying why. Secrets are validated on read (length, base64 size). Client code never reads `process.env` except `NODE_ENV`; client constants live in `src/constants/`.

**(proposed)** `config.demo` holds the safeguards: `routingNumber: "990000001"`, Member number format, fictional phone pattern. The word "demo" is never in anything users see (owner, 2026-12-15). `config.money` holds limits, thresholds, fee and interest settings, time zone.

## 8. Database connection (from conversion-tool, one addition)

`src/lib/server/utils/db.ts`: one cached Mongoose connection on `global`, reused across hot reloads and warm serverless calls; `bufferCommands: false`; `serverSelectionTimeoutMS: 10_000`; logs `error`/`disconnected`; a failed connect clears the cached promise. Route handlers call `await connectDB()` after validation.

```ts
const cached: MongooseCache = (global.mongooseCache ??= { conn: null, promise: null });
export async function connectDB() {
  if (cached.conn) return cached.conn;
  cached.promise ??= mongoose.connect(config.db.uri, { bufferCommands: false, serverSelectionTimeoutMS: 10_000 });
  try { cached.conn = await cached.promise; } catch (error) { cached.promise = null; throw error; }
  return cached.conn;
}
```

Models are registered once: `(mongoose.models.User as Model<IUser>) || mongoose.model<IUser>("User", userSchema)`. Indexes are declared on the schema (`schema.index({ user: 1, createdAt: -1 })`). Sensitive fields use `select: false` and are removed in `toJSON.transform`. Schemas use `{ timestamps: true }`.

**(proposed)** The database name comes from env (`MONGODB_DB_NAME`) and is passed as `dbName`, so dev, test and walkthrough share one URI pattern with different names, and switching to Atlas is an env change only. **(proposed)** `db.withTransaction(fn)` helper wraps `session.withTransaction` with `readConcern: "snapshot"`, `writeConcern: { w: "majority" }`, and a bounded retry on version conflicts. conversion-tool has no transactions; every money write needs one.

## 9. Logging (from conversion-tool)

`src/lib/server/utils/logger.ts`: a `Logger` class singleton with `info`, `warn`, `error(message, error, metadata)`, `debug`. One line, `[ISO time] [LEVEL] message | Metadata: {...} | Error: ...`. `info` and `debug` are silent in production; stacks only outside production. Metadata carries ids (`{ userId }`), never emails, passwords, tokens, codes or connection strings.

**(proposed)** a `requestId` (from `x-request-id`, or generated in `proxy.ts`) added to every log line and to audit records. Logs are not the audit trail: the audit log is a database collection (see docs/architecture.md).

## 10. Auth and session (from conversion-tool, changed by SECURITY)

conversion-tool (`src/lib/server/utils/auth.ts`): one stateless HS256 JWT (jose) in an httpOnly cookie, 7 days; audience per token kind (`TokenAudience`); `__Host-` cookie prefix in production; `sameSite: "lax"`; scrypt password hashes with a concurrency cap and a dummy hash so unknown emails take as long as wrong passwords; OTP codes stored as SHA-256 hashes with attempt counters; `auth.requireSession(req)` returning `{ valid, value | response }`; `proxy.ts` redirects signed-out visitors from protected pages and refuses cross-site writes by `Origin`/`Sec-Fetch-Site`; secrets for users sealed with AES-256-GCM (`secret-box.ts`).

Kept as is: jose, audiences per token kind, `__Host-` prefix, the `requireSession` shape, the dummy-hash timing defence, hashed OTPs with attempt limits, identical failure messages, `proxy.ts` origin check and security headers, `secretBox` (used for TOTP secrets).

Changed **(proposed, required by SECURITY)**, see §17 and docs/architecture.md §5:
- Short access token (10 min) + **rotating refresh token** with reuse detection, stored server-side in a `sessions` collection, so "sign out other devices" works immediately.
- **argon2id** instead of scrypt.
- `sameSite: "strict"` (we have no third-party OAuth redirect).
- CSRF: the origin check stays, plus a double-submit token header.
- `auth.requireMember(req)` / `auth.requireStaff(req, Permission.X)`: same return shape, with role checks.

## 11. Frontend → API (from conversion-tool)

- One axios instance: `src/lib/axios.ts` (`Accept: application/json`, 12 s timeout).
- One hook for requests: `src/hooks/useHttp.ts` → `{ isLoading, error, sendHttpRequest }`. It prefixes `/api/v1`, sets `Content-Type` (none for `FormData`), calls `successRes(res)`, lets `errorRes` take over by returning `false`, maps network errors and the API's `description` to `error`, and on a 401 (not on auth endpoints) saves the path in `sessionStorage` and redirects to sign-in.
- API paths as constants relative to `/api/v1`: `AUTH_API.LOGIN = "/auth/login"`, `CONVERSION_API.DETAIL = (id) => \`/conversions/${encodeURIComponent(id)}\``.
- Feature hooks own a resource's loading, polling and paging and write into Redux (`useConversions.ts`); components read the store.
- Failed requests show in the page's single error modal through `useRequestError(error, retry)` and the `request-errors` slice ("Try again" retries every failed request).
- Downloads are plain links to the API, not `useHttp`.

```ts
sendHttpRequest({
  requestConfig: { url: CONVERSION_API.LIST, method: "GET", params: params() },
  successRes: (res) => dispatch(conversionsActions.setPage(res.data.data as ConversionList)),
});
```

**(proposed) additions:** `useHttp` sends the CSRF header on writes and an `Idempotency-Key` header (a UUID made once per form submission, reused on retry) for money writes; on a 401 it tries one silent `POST /auth/refresh` before redirecting (single-flight, so parallel requests share one refresh). Successes show an MUI **snackbar** (conversion-tool has a commented-out toast here).

## 12. State management (from conversion-tool)

Redux Toolkit, `src/store/redux/index.ts`. `makeStore()` creates a store **per tab** in `ClientProvider` (`useState(makeStore)`), never a module-level store. **Nothing is persisted**: every slice reloads from the API. One folder per slice, `<name>-slice/index.ts`, exporting `xActions` and the slice as default. Local UI state stays in `useState`.

## 13. Styling (conflict: the spec requires MUI)

conversion-tool uses Tailwind CSS v4 with `cn()` (clsx + tailwind-merge) and custom color utilities (`bg-c0a0a0a`), self-hosted fonts in `globals.css`.

The spec requires **MUI with a Material Design 3 theme**. **(proposed):**
- MUI (`@mui/material`, `@mui/icons-material`, `@mui/material-nextjs` App Router cache provider), theme in `src/theme/` built from the tokens in [docs/design.md](docs/design.md). Components style through the theme and the `sx` prop; no hard-coded colours or pixel values outside `src/theme/`.
- Remove Tailwind (create-next-app installed it; `postcss.config.mjs`, `@tailwindcss/*`, the turbopack CSS rule in `next.config.ts`) so there is one styling system. Owner to confirm (architecture.md Q11).
- Fonts with `next/font` (self-hosted, like conversion-tool's self-hosted fonts).

## 14. Pages, metadata, copy (from conversion-tool)

- Route groups per area, each with its own `layout.tsx`; pages are small server components that render one client "flow" component (`<AuthFlow mode={AuthMode.SignIn} />`).
- Signed-in layouts export `robots: noIndex` metadata. **Here every page is noindex** (safeguard): root `metadata.robots = { index: false, follow: false }`, `robots.ts` disallows `/`.
- All copy in `src/resources/<area>.ts`, typed by an interface in `src/types/`, keyed by enum where pages share a component (`authFormContent: Record<AuthMode, AuthFormContent>`).
- `src/proxy.ts` guards protected pages before they render (redirect with `redirectTo`), and `utils.getSafeRedirectPath` stops open redirects.

## 15. Security habits seen in conversion-tool (keep all)

Identical messages for unknown/known accounts; dummy hash for timing; atomic attempt counters (`findOneAndUpdate` with `$lt`); rate limits per client address **and** per account; security headers on every response; HSTS on HTTPS; `__Host-` cookies; open-redirect-safe paths; secrets sealed with AES-256-GCM and a versioned format; `select: false` on secrets; no secrets in logs.

## 16. Tests (proposed: conversion-tool has none)

conversion-tool has no tests or test config. Proposed, in its style (simple, explicit):

- **Vitest** for unit and API tests. API tests import the route module and call `POST(new NextRequest(...))` directly, against the real MongoDB replica set (Docker) using the **test database** (`MONGODB_DB_NAME` from `MONGODB_TEST_DB_NAME`). A guard refuses to run if the database name doesn't end in `_test`.
- **Playwright (Chromium)** for e2e and walkthroughs, against the **walkthrough database**, with `@axe-core/playwright` for accessibility.
- Layout: `tests/unit/<module>/*.test.ts`, `tests/api/<resource>/*.test.ts`, `tests/e2e/*.spec.ts`, `tests/walkthrough/phase-N.spec.ts`, helpers in `tests/support/`. Fixtures make two members to prove isolation.
- Every route gets: success, validation (including unknown field), unauthenticated, wrong role, other member's resource (404, not 403, so ids aren't confirmed), rate limit.
- Ledger worked examples are asserted field by field (see docs/architecture.md §4).

## 17. Conflicts with the spec

| # | conversion-tool does | Spec requires | Proposed choice |
|---|---|---|---|
| C1 | `stripUnknown: true` (drops unknown fields) | Unknown fields rejected | `allowUnknown: false`, 400 on unknown fields (§5) |
| C2 | scrypt password hashing | argon2 or bcrypt | argon2id (`@node-rs/argon2`, prebuilt binaries), same concurrency cap and dummy-hash timing defence |
| C3 | One stateless 7-day JWT, sign-out only clears the cookie | Short access tokens, rotating refresh tokens with reuse detection, session list, sign out other devices | 10-min access JWT carrying a session id, checked against `sessions` on each request; opaque refresh token rotated on use; reuse revokes the family |
| C4 | CSRF by `Origin`/`Sec-Fetch-Site` check only, `sameSite: "lax"` | CSRF protection for cookie auth | Keep the origin check, use `sameSite: "strict"`, add a double-submit CSRF token header |
| C5 | Rate limits in memory, per server | Rate limits on auth and money routes, must work on the deployment target | MongoDB-backed counters with a TTL index (owner question Q2) |
| C6 | Tailwind CSS | MUI with MD3 theme | MUI; remove Tailwind (§13, owner question Q11) |
| C7 | Robots index public pages | Public pages noindex | Every page noindex; `robots.ts` disallows all |
| C8 | Real email via Resend | Deployed demo sends no real email unless the owner decides | `email` util with a `log` transport (outbox collection + logger) as default; Resend kept as an option behind config |
| C9 | No tests | Testing standard | §16 |
| C10 | No transactions | Every money movement in one MongoDB transaction | `db.withTransaction` (§8) |
| C11 | `AUTH_KEYS.TOKEN` constant (unused leftover) | Tokens never in browser storage | Not copied. Tokens only in httpOnly cookies. Nothing persisted in Redux. |

No conversion-tool code stores tokens in `localStorage` (checked: no `localStorage` or `js-cookie` use in `src/`). The design reference (american-digital-bank) does: it persists a token with `redux-persist` to `localStorage`. That pattern is **not** used here (see docs/design.md §11).
