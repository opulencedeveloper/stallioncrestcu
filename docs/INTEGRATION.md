# Running Tavrenholt in your own system

**Student project. Not a real financial institution.**

This guide is for an institution that wants to run Tavrenholt with its own members, money and services. Tavrenholt was built as a student project: every outside service a credit union depends on (an identity check, the payment network, check collection, a card processor) is replaced here by fixed rules inside the app. Each section below names the file or module, what it does now and what it would need to do in a real system.

Everything that moves money goes through the ledger service (`src/lib/server/ledger/service.ts`): double entry, integer cents, one MongoDB transaction per journal, append-only entries, reversing entries for corrections and an idempotency key on every write. Whatever you connect, keep it behind that service; `npm run ledger:verify` checks every balance against the entries.

Design decisions are numbered (D1, D2 …) in [architecture.md](architecture.md) §12.

## 1. What to replace or connect

### Social Security numbers

- **Where:** `src/utils/ssn.ts` (the rule, used by the browser and the server alike); the texts in `src/resources/membership.ts`; the sealing in `src/lib/server/utils/identity-vault.ts`. Decisions D93 and D96.
- **Now:** only numbers that cannot belong to anyone pass: the three specimen numbers 123-45-6789, 078-05-1120 and 219-09-9999, or a number that starts with 9, has 20 to 27 as its middle pair and doesn't end in 0000. Every other number is refused before it is sent and refused again by the server, and is never stored. There is no setting, argument or variable that changes this, on purpose.
- **Would need:** the rule replaced by the usual format check (no 000, 666 or 9xx area, no 00 group, no 0000 serial). The texts that explain the rule to the member would have to be rewritten. Accepted numbers are already sealed with their own key and bound to their member; members and staff see only the last 4. Any number of memberships may hold a specimen number today (D96). A real system would allow one membership per person.

### The identity check

- **Where:** `src/lib/server/member/identity-check.ts`, called from the membership application (`src/lib/server/member/application.ts`).
- **Now:** fixed rules on this server, and no agency, bureau or outside service is asked. Citizenship "Neither" is refused on the form. A number ending in 9001 is not opened. A number another membership already holds is not opened. Everything else is opened.
- **Would need:** a call to your identity verification and screening provider (identity, sanctions lists, fraud checks), with its answer recorded. An application that isn't opened is deleted today. You may need to keep it for your records instead.

### Phone numbers

- **Where:** `PHONE_PATTERN` in `src/constants/auth.ts`, checked again on the server (`src/lib/server/member/interface.ts` and the member validator).
- **Now:** only 555-0100 to 555-0199, with any area code from 2xx to 9xx. These numbers are set aside for fiction. No text message is ever sent: codes go by email.
- **Would need:** a normal US phone check. If you want codes sent by text message, you would also need a messaging provider.

### The routing number and the other banks (transfers with other banks)

- **Where:** `config.app.routingNumber` and `config.externalTransfers.banks` in `src/lib/server/config/index.ts`. The answers by last four digits are in `src/lib/server/linked-account/constant.ts`. The steps are in `src/lib/server/external-transfer/` (`steps.ts`, `rules.ts`, `service.ts`), the jobs in `src/lib/server/job/`, and the business calendar in `src/lib/server/utils/business-calendar.ts`. Decisions D49, D50 and D53.
- **Now:** Tavrenholt's own routing number is 990000001. It fails the routing checksum, and its first two digits are outside every valid range. The five other banks are invented: Larkmoor 960000003, Tarnwick 950000004, Ferrowmere 940000006, Osterfell 970000002 and Brindlecove 930000007. A transfer is submitted, processed at the 4:00 PM New York cut-off, settled on the next business day, and can come back as returned one business day later. The jobs move it from step to step. The money moves only between the member's account, a clearing account and the settlement account in the app's own ledger, and nothing leaves the app.
- **Would need:**
  - your real routing number;
  - linked accounts verified by trial deposits or an account-verification provider, not by the bank list;
  - the ACH processor or your core's payment module, so the cut-off job writes a NACHA file or calls its API;
  - settlement and return codes read from what the network sends back, instead of the last-four rule.

  The steps, the holds and the ledger journals can stay as they are. Bill pay (`src/lib/server/bill-payment/`, the billers in `src/lib/server/payee/constant.ts`) uses the same steps and would need a bill-pay provider.

### Check deposits and check collection

- **Where:** `src/lib/server/check-deposit/` (the deposit, the staff review, and the jobs that release and collect). The check is drawn on the page by `src/components/` under check deposit; the words are in `src/resources/check-deposits.ts`. Decisions D64 to D66 and D101.
- **Now:** nothing is uploaded. The app makes a check for an amount the member picks. It is drawn on Osterfell Bank, payer Thornquell Supply Co., both invented. Staff approve or reject it by comparing three amounts. The first $275.00 becomes available on the next business day after the day it counts, the rest on the second. The `check-collection` job then records the money as collected. No check is ever returned.
- **Would need:**
  - a capture step with images (front and back) and their storage;
  - a remote deposit capture vendor, or your item processor, for duplicate detection and collection;
  - returned items, with the reversal through the ledger service.

  The hold rules (`src/lib/server/hold/`) can stay.

### Cards

- **Where:** `src/lib/server/card/service.ts` (`issue`, `issueIfMissing`) and `src/constants/cards.ts`.
- **Now:** each checking account gets one virtual debit card of the app's own design: the last 4 digits (random), an expiry and the name. There is no full card number, no CVV, no card network and no card payments. Freezing a card or reporting it lost changes only its status, and a lost card is replaced at once.
- **Would need:** a card processor or issuer. Issuing, freezing and replacing would call its API, and card payments would post to the ledger as journals. Full card numbers would stay with the processor (PCI DSS).

### Email

- **Where:** `src/lib/server/email/` (`service.ts`, `resend.ts`, `template.ts`, `settings.ts`). The settings are `EMAIL_TRANSPORT`, `MAIL_FROM` and `RESEND_API_KEY`.
- **Now:** on a laptop each email is printed in the terminal and nothing is sent. That transport is refused when the app is hosted. A hosted app sends through Resend, from an address on a domain verified there. Reserved example addresses never get an email, and at most 90 are sent per UTC day, under Resend's free 100. Tests never send.
- **Would need:** your own sending domain and provider, or another adapter beside `resend.ts`. The daily cap (`config.email.perDay`) would be raised to suit your volume.

### The name, logo and icons

- **Where:** `src/constants/brand.ts` (the name, in one place); `src/components/shared/Logo.tsx` (the logo); `src/app/icon.svg`, `src/app/apple-icon.png` and `src/app/favicon.ico` (the browser icons). Names users never see (databases, cookies, the token issuer, key labels) are listed in architecture.md §2 and don't follow the brand.
- **Now:** "Tavrenholt", with a logo and icons made for this project.
- **Would need:** your name in `brand.ts`, which renames every page, email, notification and the authenticator entry. Your logo would go in `Logo.tsx` and your icons in the three files.

### The footer line

- **Where:** `src/resources/layout.ts` (`siteNotice`), drawn by `src/components/layout/SiteNotice.tsx`; the same words are in the emails (`config` in `src/lib/server/config/index.ts`) and on printed statements and checks (`src/resources/check-deposits.ts`).
- **Now:** "Student project. Not a real financial institution." on every page, email and printed statement. It can never be hidden, covered or dismissed, and tests check for it.
- **Would need:** it removed, together with the tests that look for it, only once every item in this section is replaced. While anything in the app still works by the rules above, the line must stay.

### The database and every key

- **Where:** `src/lib/server/config/index.ts` reads every setting; `.env.example` lists them by name. Nothing else reads the environment.
- **Now:** MongoDB on a replica set, needed for transactions: Docker on a laptop, MongoDB Atlas when hosted. The keys:
  - `JWT_SECRET` (at least 32 characters) signs the session tokens.
  - `TOKEN_ENCRYPTION_KEY` (32 bytes, base64) seals the two-factor secrets and the identity numbers.
  - `JOBS_SECRET` or `CRON_SECRET` lets a scheduler call the job address.
  - `RESEND_API_KEY` sends email.
  - `MONGODB_URI` and `MONGODB_DB_NAME` name the database.

  Each place has its own values: the hosted app never uses the laptop's.
- **Would need:**
  - your own database, with backups and point-in-time recovery;
  - keys held in a secrets manager or HSM, and a plan for rotating them (changing `TOKEN_ENCRYPTION_KEY` needs every sealed value opened and sealed again);
  - network rules that let only your servers reach the database.

### Staff accounts

- **Where:** `scripts/seed-staff.ts` (made from `SEED_ADMIN_*`, `SEED_TELLER_*`, `SEED_SUPPORT_*` and the optional `SEED_ADMIN_2_*`); roles in `src/lib/server/staff/enum.ts`; the staff console under `src/app/staff`.
- **Now:** three roles: teller, support, and compliance admin (shown as Manager). Staff sign in with a password and two-factor. A Manager manages the other staff and approves a reversal someone else asked for. Cash of $1,000.00 or more needs a second Manager (D75, D104 to D107). Staff can never set a balance: every change of money is a journal with an audit record.
- **Would need:** sign-in through your directory (SAML or OpenID Connect), with roles from your groups instead of seeded accounts.

### The reset command

- **Where:** `npm run reset:production -- --confirm <production database name>`, in `scripts/reset-production.ts`, with its refusals in `scripts/seed-guards.ts` and the emptying in `scripts/production-reset.ts`.
- **Now:** it empties every collection of the production database except the staff and the email count, records that it did, makes the internal accounts again at $0.00 and seeds the staff. It refuses:
  - any database but the production one;
  - a Mac;
  - an app whose `APP_URL` is the computer itself;
  - any moment before 00:00 New York time on 2026-12-29 (the owner's rule: nothing deletes member data on or before the presentation day, 2026-12-28);
  - a missing or wrong `--confirm`.

  It is never used in production (owner, 2026-12-25): the code is kept, but nothing schedules it and it isn't on the server.
- **Would need:** removing. A real institution never empties member data. Delete the command and `npm run seed -- --staff-only` stays the way to start an empty database.

### Hosting

- **Where:** README.md, "Hosting"; architecture.md §8.
- **Now:** a shared cPanel account running Node.js through Passenger, MongoDB Atlas's free tier, and a cPanel cron job for the jobs every few minutes.
- **Would need:** hosting your own compliance rules accept. That means at least two app servers behind a load balancer, a dedicated database cluster with backups, monitoring and alerts, a scheduler that runs the jobs exactly once, and logs kept for your retention period.

## 2. What a tester can use today

| What | Use | What happens |
|---|---|---|
| Social Security number | 123-45-6789, 078-05-1120 or 219-09-9999 | accepted, for any number of members |
| Social Security number | 9, then two digits, then 20 to 27, then four digits not 0000, for example 912-24-1234 | accepted |
| Social Security number | ending in 9001, for example 912-24-9001 | the membership is not opened |
| Social Security number | anything else | refused on the form, never stored |
| Citizenship | "Neither" | refused on the form |
| Phone | any area code, then 555-0100 to 555-0199, for example (212) 555-0142 | accepted; nothing else is |
| Email | an address you can read | the code arrives there (on a laptop, in the terminal) |
| Account at another bank | 12 digits starting with 99, for example 990012344021 | accepted at the five banks below |
| Tarnwick Bank 950000004 | account ending 9083 | sending there comes back: no account found (R03) |
| Ferrowmere Bank 940000006 | account ending 1174 | bringing money from there comes back: not enough money (R01) |
| Osterfell Bank 970000002 | account ending 5508 | both ways come back: account closed (R02) |
| Larkmoor 960000003, Brindlecove 930000007, any other number | any | works |
| Corvaline Mobile | ••••3304 | the bill payment comes back after delivery: no account found (R03) |
| Ombrevale Card Services | ••••5512 | the bill payment comes back after delivery: account closed (R02) |
| Any other biller account | | delivered on the next business day after the cut-off |

The dates follow business days in New York: Monday to Friday without Federal Reserve holidays, cut-off 4:00 PM. A transfer to another bank settles on the next business day, and a return comes one business day after that. Money brought in from another bank is held until the second business day after settlement. Members are never told the answers in advance.
