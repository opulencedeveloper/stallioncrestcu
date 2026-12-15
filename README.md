# Stallion Crest Credit Union

**Student project. Not a real financial institution.**

A portfolio project that behaves like a US credit union's online banking: membership, two-factor sign-in, a double-entry ledger, accounts, history and statements. There is no real money, no real bank connection and no real customer.

## What is simulated, and what is never here

- All money is simulated. Balances only change through ledger journals with an audit trail: no screen, route or staff tool can set or type a balance.
- Enter made-up details only. There is no Social Security number field: every member gets a generated Member number. Phone numbers must be fictional (555-0100 to 555-0199).
- No real email is sent. The Inbox page shows messages for sign-ups started in your browser, plus reset codes and security emails for accounts your browser has signed in to.
- The routing number is a fixed fake one that no real bank can have: its prefix is outside every valid range and it fails the routing checksum.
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
