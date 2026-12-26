# Tavren Holt

**Tavren Holt · DEMO: STUDENT PROJECT**

Tavren Holt (named Stallion Crest Credit Union until 2026-12-21; the repository, folder and database names keep the old name) is a portfolio project that behaves like a US credit union's online banking: membership, two-factor sign-in, a double-entry ledger, accounts, history, statements, transfers, bill pay and schedules, also with invented other banks and billers. There is no real money, no real bank connection and no real customer.

## What is simulated, and what is never here

- All money is simulated. Balances only change through ledger journals with an audit trail: no screen, route or staff tool can set or type a balance.
- Never enter a real person's details, apart from an email address that can receive your code. The Social Security number field accepts only numbers that belong to nobody (see "Opening a membership"), and phone numbers must be fictional (555-0100 to 555-0199). Accounts at other banks, and recipients abroad, are typed by the member (owner, 2026-12-25): no money ever leaves the app.
- Codes and security alerts go by email. On a laptop every email is printed in the terminal and nothing is sent; only a hosted app sends real email. No page ever shows a code.
- The routing number is a fixed fake one that no real bank can have: its prefix is outside every valid range and it fails the routing checksum. The check for mobile deposit is drawn on Osterfell Bank, one of the invented banks below, never on Tavren Holt.
- Nothing can be uploaded: no photo, image or document. Mobile check deposit uses a check the app makes and draws on the page. No check is ever returned (bounced) in this project: an approved check is collected, simulated, two business days after it counts.
- No transfer ever leaves the project, no card number is usable, and there are no real interest rates or market data.
- No page is meant for search engines (`noindex` everywhere).

## Built with

Next.js (App Router), React, TypeScript, MUI with Material Design 3 tokens, MongoDB with Mongoose (transactions on a replica set), Vitest and Playwright.

## Run it

You need Node.js, Docker and a `.env.local` file with the variables named in `.env.example`.

```bash
./init.sh            # starts MongoDB in Docker and the app
npm run seed         # two made-up members and three staff accounts
```

### Where the codes are

On the laptop nothing is emailed: the whole message, with its 6-digit code, is printed in the terminal where the app runs. Look there after signing up or asking for a password reset. That is allowed only while `APP_URL` is localhost and no hosting variable (such as `VERCEL`) is set; anywhere else the app refuses to start that way.

To send real email from a hosted app, set `EMAIL_TRANSPORT` to `resend`, and set `MAIL_FROM` (an address on a domain verified at Resend) and `RESEND_API_KEY`. The app refuses to start while one of them is missing. Reserved example addresses (such as `@example.com`) never get an email, and at most 90 are sent per UTC day, the day by which Resend counts its free 100.

### Opening a membership

Sign-up asks what a credit union normally asks. The Social Security number field accepts 9 digits, with or without dashes, only when the number is one of these; every other number is refused and never stored:

- a well-known specimen number: 123-45-6789, 078-05-1120 or 219-09-9999;
- a number that starts with 9, has 20 to 27 in the middle and doesn't end in 0000, for example 912-24-1234. The Social Security Administration has never assigned a number starting with 9, and those middle pairs aren't used for tax numbers either.

The number is kept sealed. Nothing in the app opens it again: members and staff see only the last 4.

After the email code, the app itself decides by fixed rules. No agency or outside service is asked:

| What was entered | Answer |
|---|---|
| Citizenship "Neither" | refused on the form |
| A number ending in 9001, for example 912-24-9001 | not opened |
| A number that another membership holds already | not opened, on the same page with the same words |
| One of the three specimen numbers | opened, for any number of members |
| Anything else that the field accepts | opened |

An application that isn't opened is deleted, and its email address can be used to sign up again.

### Transfers with other banks

A member types the bank's name, a 9-digit routing number and the account number there (4 to 17 digits) (owner, 2026-12-25; before, only five invented banks could be chosen). The account number is sealed for the member, only its last 4 are shown, and the routing number is never kept. A transfer goes through its steps on business days (Monday to Friday without Federal Reserve holidays, cut-off 4:00 PM New York time), and a job takes it from one to the next:

```bash
npm run jobs:run -- due          # whatever is due now; or one or more job names:
                                 # schedules, ach-cutoff, ach-settlement, ach-returns, hold-release,
                                 # interest-accrual, interest-posting, monthly-fee,
                                 # check-collection, certificate-maturity, certificate-notice,
                                 # unused-checks, unfinished-applications
npm run jobs:watch               # the same every minute, until you stop it
```

Days without a run are no problem: the next one catches up. The hosted app will run on cPanel's Node.js hosting (Setup Node.js App, run by Passenger), set up in Phase 7. There a cPanel Cron Job runs `npm run jobs:run -- due` every few minutes in the app's own Node environment, or calls `/api/internal/jobs/due` with `Authorization: Bearer <secret>`, where the secret is `JOBS_SECRET` or `CRON_SECRET`; when both are set, either one gets in. With neither, the address doesn't exist (404). Without the secret, or with a wrong one, it answers 401 "Not allowed." and says nothing more.

How an account answers depends on the last 4 digits of its number, at any bank. Members are never told in advance:

| Account ending in | Sending money there | Bringing money from there |
|---|---|---|
| 9083 | returned: no account found (R03) | works |
| 1174 | works | returned: not enough money (R01) |
| 5508 | returned: account closed (R02) | returned: account closed (R02) |
| anything else | works | works |

Accounts linked before 2026-12-25 keep the invented bank they were linked at: Larkmoor Bank 960000003, Tarnwick Bank 950000004, Ferrowmere Bank 940000006, Osterfell Bank 970000002 and Brindlecove Bank 930000007.

### Transfers abroad

"Send money abroad" (owner, 2026-12-25) sends US dollars from checking or savings to a recipient in one of eleven countries: the United Kingdom, Germany, France, Spain, Ireland, the Netherlands, Switzerland, Poland, the United Arab Emirates, Brazil and China. The member types the bank's name, its SWIFT/BIC code (8 or 11 characters, with the country's 2 letters in the middle), the recipient's name and their IBAN (the country's length and check digits are checked). China has no IBANs: there the recipient's account number is typed instead, 8 to 30 digits. The recipient's amount uses a fixed rate per currency in `src/lib/server/international/constant.ts`; nothing is fetched, and there is no fee. Only the last 4 of the IBAN or account number are kept. The transfer goes through the same steps, holds and journals as money sent to another bank, with no limit, and can be cancelled until it leaves. It can't be scheduled.

| IBAN or account number ending in | What the bank abroad does |
|---|---|
| 9083 | returned: no account found (R03) |
| 5508 | returned: account closed (R02) |
| anything else | works |

### Deposits and transfers have no limit

Deposits are unlimited in this test app (owner, 2026-12-25): a staff cash deposit, a mobile check deposit and money brought in from another bank can be any amount, and a staff cash deposit posts at once, with no Manager's approval. Technically the ceiling is $1,000,000,000.00 an amount, so every sum stays a whole number of cents. A cash withdrawal at the counter (a withdrawal slip; there are no ATMs) has no limit either, up to the available balance, and a Manager still approves one of $1,000.00 or more in a day. Transfers have no limit either (owner, 2026-12-25): between a member's own accounts, to another member (the first-day rule for someone new included), to other banks, bill payments and transfers abroad can each be any amount up to the available balance. The screens name no limit amount; past the technical ceiling the answer is only "That amount is too large."

### Past activity (staff)

A Manager can give a member a history: on the member's page in the staff console, "Add past activity" adds credits and debits to their checking or savings, each with an amount, a description the member sees ("Payroll – Acme Corp") and a date from today back to two years ago. Each one is a real, balanced entry against the internal account `PAST_ACTIVITY_SIM`, so it shows in the member's history, statements and CSV export on that date, mixed with everything else, and the balance moves with it; `ledger:verify` keeps passing.

- Entries go in date order on each account, oldest first: an entry can't be dated before the account's latest one. Add the past before the member does anything else.
- An entry before the account's opening moves the opening back to its date.
- From the first past entry, the interest and fee jobs leave the account alone. Press **Finish** when done: at their next run they work out interest and the monthly fee for those months, posted today.
- Once a job has closed a day of an account (the nightly interest accrual, from the day after it opens), no entry can go on or before that day.

### Cards

Every checking account has one virtual debit card of our own design: the last 4 digits, an expiry and the name, and nothing more. No full card number is ever made, there is no CVV, and no card network is named. No card payments exist in this project, so freezing a card and reporting it lost change its status only. A lost card is replaced at once.

### Bill pay and schedules

Payees are invented billers too: a member picks a biller from a list (electricity, water, phone, internet, credit card, insurance, rent), then one of its sample accounts, and may give it a nickname. Nobody types a name, an address or an account number. A bill payment goes from checking through the same steps and jobs as a transfer to another bank, and is delivered on the next business day after the cut-off.

| Biller | Sample accounts | Paying there |
|---|---|---|
| Velmorra Electric (electricity) | ••••4410, ••••4427 | delivered |
| Tolvane Water (water) | ••••2093 | delivered |
| Corvaline Mobile (phone) | ••••3304 | returned after delivery: no account found (R03) |
| Corvaline Mobile (phone) | ••••3311 | delivered |
| Brackenlit Fiber (internet) | ••••7731, ••••7748 | delivered |
| Ombrevale Card Services (credit card) | ••••5512 | returned after delivery: account closed (R02) |
| Ombrevale Card Services (credit card) | ••••5529 | delivered |
| Kestlemere Insurance (insurance) | ••••8806 | delivered |
| Wrenholt Court Apartments (rent) | ••••1162 | delivered |

Members are never told this in advance. Every name was searched on the web first: none belongs to a real company.

### Share certificates and check deposits

A member can open a 12-month share certificate (Interest rate 3.50%, APY 3.56%) from checking or savings, $500.00 to $25,000.00, at most 5 open at once. At maturity it renews or pays out, as the member chose; closing early costs 90 days of interest. A certificate never takes part in any other transfer.

Mobile check deposit: get a check for an amount you pick, made out to you and drawn on the page (front, back and a text version), then type the amount and deposit it to checking or savings. A check can be in one deposit at a time; after a rejection it can be deposited again, and staff see that. A check nobody deposits is deleted after 24 hours (job `unused-checks`). Staff with the review permission approve or reject a deposit in the staff console: approving needs the amount they read, the amount on the check and the amount the member typed to be the same. An approved deposit's first $275.00 is available on the next business day after the day it counts (approvals from 5:00 PM ET, and on weekends and holidays, count on the next business day), the rest on the second. The check's payer, Thornquell Supply Co., is invented, and was searched on the web first.

Any transfer or bill payment can also be set up for a later date or to repeat. The `schedules` job, first in `due`, makes each date's transfer from 00:00 New York time, through the same rules as one the member sends; one that can't go (not enough money, a limit, an account that can't be used) is skipped with the reason, an alert and an email, and the schedule goes on.

## Hosting

Live at **https://Tavren Holt.com** since 2026-12-25.

- **Hosting:** Namecheap shared hosting (cPanel, CloudLinux, the LiteSpeed web server), bought for 6 months. The app runs through cPanel's "Setup Node.js App" on Node.js 22.24.0, in its own folder outside `public_html`, started by `app.js`. The host's Linux is too old for Next.js's compiler, so the app is built on the laptop and the host only runs it; that is also why the settings file is `next.config.mjs`, which Node.js reads by itself.
- **Database:** MongoDB Atlas, free M0 cluster, database `stallioncrestcu_prod`, with its own user that can read and write only that database. Only the server's addresses may connect: on shared hosting the server connects out from its own address, not the one the domain points to, so Atlas lists both.
- **Email:** Resend, from an address on the domain.
- **Jobs:** a cPanel Cron Job runs whatever is due every few minutes.
- **Secrets:** the production values are new ones, set by the owner on the host, never the laptop's.

The production database starts with staff only and no money:

```bash
npm run seed -- --staff-only     # internal accounts at $0.00 and the staff; no members. Running it again changes nothing
npm run ledger:verify
```

The full seed (with members and their opening deposits) refuses the production database and any hosted app. `--staff-only` refuses the laptop's development database, which keeps its seeded members.

### How to deploy again

On the laptop:

1. Commit the change and push it. The package refuses uncommitted changes, so the live site always matches a commit.
2. `npm run package:host` builds the committed code and writes `deploy/Tavren Holt-<commit>.zip`: only what the running app uses (`app.js`, `package.json`, `package-lock.json`, `next.config.mjs` and the build in `.next`), never an env file, the source, the docs or `node_modules`.

In cPanel:

3. **File Manager**, in the app's folder: delete the old `.next` folder. Leave `node_modules`, `tmp` and `stderr.log`.
4. **Upload** the zip, then right-click it and choose **Extract**, letting it overwrite. Delete the zip.
5. Only if `package.json` changed: **Setup Node.js App**, the app, **Run NPM Install**.
6. **Setup Node.js App**, the app, **Restart**. LiteSpeed starts it again on the next visit, which takes up to a minute.

The environment variables stay in the app's settings in cPanel between deploys, and a deploy doesn't touch the database. If the site answers 503, the reason is in `stderr.log` in the app's folder: the app names a missing or wrong setting, never its value.

### The reset command: never used in production

`npm run reset:production -- --confirm stallioncrestcu_prod` empties the production database's member data and seeds the staff again. Only the staff and the day's email count are kept. It refuses:

- any database but the production one;
- a Mac;
- an app whose `APP_URL` is this computer;
- a missing or wrong `--confirm`;
- **any moment before 00:00 New York time on Tuesday 2026-12-29.** That is the owner's rule: nothing deletes member data on or before the presentation on 2026-12-28. It is a date check in the code, whoever runs the command and however it is started.

**It is never used in production (owner, 2026-12-25).** The code stays in the repository, but it is not scheduled, no cron job runs it, and it isn't even on the server: the host package holds only the running app. The production data is only ever changed by the app itself.

## Check it

```bash
npm run typecheck && npm run lint
npm run test             # unit and API tests, in their own database
npm run ledger:verify    # read-only check of every balance against the ledger
npm run walkthrough      # Chromium walkthrough, in its own database
```

Walkthrough reports are in [docs/qa](docs/qa).

## Documents

- [PROJECT_SPEC.md](PROJECT_SPEC.md): scope and safeguards
- [docs/architecture.md](docs/architecture.md): data model, ledger, security, decisions
- [docs/design.md](docs/design.md): design tokens and layout rules
- [CONVENTIONS.md](CONVENTIONS.md): how the code is written
- [PROGRESS.md](PROGRESS.md): current state
- [docs/INTEGRATION.md](docs/INTEGRATION.md): what a real institution would replace or connect, and the numbers a tester can use
- [docs/PRESENTING.md](docs/PRESENTING.md): the presentation on 2026-12-28
