# Phase 6B report: reversals with a second approver, member disputes with provisional credit, the audit log viewer, full audit coverage, no balance editing anywhere

Date: 2026-12-20. Student project: no real money, banks or customers.

## Commits
- **Final commit:** the one that adds this report, PROGRESS.md and feature_list.json. The message that sends the report names it.
- **The walkthroughs ran on:** 174a857 (the final set).
- **The unit and API tests ran on:** 84c6981 (the full suite, run again after the final set). Between 174a857 and 84c6981 only docs/architecture.md §9.1 and the audit coverage test and its cases changed: no application code. The walkthroughs on 174a857 therefore ran the same application as the suite. An earlier full run on 747d9cf also passed (2,518 tests).
- **This phase's commits:**
  - Task 1 a, member search with spaces: 307f699.
  - Task 1 b, one shared multi-line note field: 5f1f5f4.
  - Task 1 c and d, 6A approval and the 6B feature ids: a0cb0ce.
  - Design (D75 to D81, E8 and E9 rewritten, E18 and E19): a4e9a0e.
  - Server, reversals and disputes: dafd84a.
  - Server, the audit log viewer, staff public ids, history marks and audited staff check-deposit reads: 251fbc3.
  - Continue-from-here notes: b44779b, 2ed8f5a.
  - No balance editing (STAFF-009): 55e3cda.
  - Full audit coverage (AUD-001): 2b46bb3.
  - Expectations brought up to date: 48ce9dd.
  - Planted ledger:verify mistakes, failures after each write, races and the random sequence: 291de22.
  - Screens: 02eb48f.
  - Fixes found while walking through: 0042d7d (dispute notification link), 5407a1d (320 px).
  - phase-6b walkthrough: 747d9cf.
  - The fix found by the first final set: 174a857.
  - The audit coverage table completed (found while writing this report): 84c6981.

## What was built
- **Reversals (D75, STAFF-006):**
  - Permissions `ReversalsRequest` (teller, compliance_admin) and `ReversalsApprove` (compliance_admin). The map still matches the §6 table (its test passes).
  - "Reverse transaction" appears on a reversible journal row of the staff member view's account history. It opens `/staff/members/[publicId]/reversals/new?reference=`, a form on its own route. The form shows the reference, date, type, every entry (masked account, short name, amount) and the total. It also has a reason from the fixed list (`posted_in_error`, `duplicate`, `member_request`, `suspected_fraud`, `other`) and a staff note (required for `other`, at most 500 characters, never shown to members). Then a confirm dialog shows one line per account with available before and after.
  - Under $1,000.00, the reversal posts at once in one transaction:
    - the `reversal_requests` record (`posted`, `requestedBy`);
    - journal `reversal` with the sides swapped, `reversesJournalId`, dated today, memo "Reversal", key `reversal:<journalId>`;
    - the audit records;
    - "Transaction reversed" to every member touched, with an email to the one debited.
  - $1,000.00 and above: the request is stored `pending` (202) and nothing moves. A compliance_admin who isn't the requester approves it (everything rechecked inside the transaction) or rejects it with a reason (`not_justified`, `wrong_transaction`, `member_contacted`, `other`) and a note. The requester gets `requester_cannot_approve` (403, audited) and may cancel their own pending request. Pending requests never expire.
  - Every member account that the reversal debits needs available ≥ its debit, checked inside the transaction with every hold counted and never overdraft protection. If an account is short, the answer names the available amount, and a pending request stays pending. An account that isn't open is refused (`account_not_open`). A locked member's accounts are reversed into and out of the same way (D72).
  - `/staff/reversals`:
    - a teller sees their own requests;
    - a compliance_admin sees the approval queue (its count, oldest first) and all requests;
    - each request page shows Approve, Reject and Cancel request only to whoever may use them.
  - Every write is protected by an Idempotency-Key (scope `staff:<id>`), CSRF, origin, limits per address and per staff member, and refusal of unknown fields. The role is read live at each step and again inside the transaction.
- **Member disputes (D76, DISP-001):**
  - "Dispute this transaction" appears on a posted debit in the member's own history of type `p2p_transfer` (sent), `ach_out`, `billpay` (once finished) or `fee`, within 60 calendar days by the money clock.
  - The form is at `/accounts/[id]/dispute?reference=`. It has a reason (`not_authorized`, `wrong_amount`, `duplicate`, `not_received`, `other`), an amount from $0.01 up to the entry (the whole entry by default) and a required description of at most 500 characters.
  - Only one dispute per entry ever counts (a withdrawn one excepted). A member can have at most 10 open.
  - The routes are held to the money routes' list of checks by name. "Dispute received" comes with a DSP reference, a notification and an email.
  - Withdraw works while the dispute is `submitted`.
  - History rows show "Disputed" with a link. `/disputes` and `/disputes/[id]` give the states and the outcome in plain words, never a staff note. "Your disputes" is on `/accounts` (design.md §7), not a sixth bottom item. Another member's dispute, or a made-up id, answers 404.
- **Dispute resolution (D77, DISP-002):**
  - Permission `DisputesResolve` (compliance_admin).
  - `/staff/disputes` is the queue: the open ones, their count, oldest first. `/staff/disputes/[id]` shows the transaction and its entries, the member (with a link to the member view), the member's reason and description, and the history.
  - The actions each take a reason from a fixed list, a note and a confirm dialog that says exactly what happens:
    - **post provisional credit** (`dispute_credit`): DISPUTE_PROVISIONAL debit, the member's account credit;
    - **resolve for the member** (`dispute_resolution`): with provisional credit, DISPUTE_LOSS debit and DISPUTE_PROVISIONAL credit; without it, DISPUTE_LOSS debit and the member's account credit;
    - **resolve for the credit union**: without provisional credit, no money moves. With it (`dispute_reversal`), the member is debited up to available, any shortfall goes to DISPUTE_LOSS and DISPUTE_PROVISIONAL is credited the whole amount. The shortfall is stored and shown to staff.
  - Each action is conditional on the dispute's `revision`. Keys `dispute-credit:<id>` and `dispute-resolve:<id>`.
- **The audit log viewer (D78, STAFF-008):**
  - Support see only their own actions (`AuditReadOwn`), and any other actor in the request is refused (403, audited). Compliance_admin see all (`AuditReadAll`). Tellers have neither, and no Audit log item.
  - `/staff/audit` lists records newest first, 50 a page by cursor. Filters: New York dates, action, outcome, actor and target member by Member number.
  - Each row: time (ET), actor, action in words, outcome and a masked target. The detail adds ip, user agent, requestId, the first 8 characters of the session id, the reason code and the changes summary (allowed detail keys only).
  - Each record shows whether its hash matches its content and the one before it.
  - Every view is audited as `audit.viewed`, with the filter kinds used and never the filter text.
  - Read only: a test proves the viewer's routes have no write.
  - `GET /api/v1/staff/audit/actors` gives the filters' choices, including every action with its words.
- **Full audit coverage (D79, AUD-001):** the §9.1 table, its coverage test and the scan (see Audit coverage below). The 5B staff check-deposit queue, page and images are now audited too.
- **No balance editing (D80, STAFF-009):** the schema scan, the money-route list, the walkthrough's input check per page, and `balanceCents` refused as an unknown field (see below).
- **GL accounts (D81):** DISPUTE_PROVISIONAL and DISPUTE_LOSS, made by `ensureInternalAccounts` at $0.00, debit-normal. On dev they appeared when the ledger's own setup ran (11 → 13 accounts, no money moved).
- **ledger:verify (read only), extended for reversals:**
  - every reversal mirrors its original, is the only one for it, and has its posted request and audit records;
  - at $1,000.00 and above it has an approver other than the requester, holding `ReversalsApprove`;
  - no reversal took available below zero;
  - FEE_INCOME counts reversed fees.
- **ledger:verify, extended for disputes:**
  - DISPUTE_PROVISIONAL equals the open provisional credits;
  - DISPUTE_LOSS equals the amounts resolved for members plus the shortfalls;
  - dispute journals and disputes point to each other;
  - no dispute is larger than its entry or opened after 60 days;
  - no member account is below zero.
- **Screens:**
  - Staff navigation and home cards by role (design.md): teller sees Members, Check deposits and Reversals; support Members and Audit log; compliance_admin Members, Check deposits, Reversals, Disputes and Audit log.
  - History rows show "Reversed" / "See the reversal", "Reversal of J…" and "Disputed", in words and colour, with the running balance unchanged.
  - Every new page has loading, empty, error and not-found states.

## Task 1
- **a) Member search with spaces (307f699):** without a comma, the text is now read both as a last-name prefix and as a last name followed by a first name, and a member who matches either is listed. "Van der Westhuizen-Okonkwo" finds the member. "Okonkwo Van"-style queries and "Last, First" work as D67 says (D67 updated).
  - The API test failed first.
  - The 6A walkthrough's 320 px step types the whole last name again instead of "Van". This is a changed step and it is stricter.
- **b) One shared multi-line note field (5f1f5f4):** `NoteField` scrolls its whole frame into view on focus (the 6A hold-note fix). It is used by:
  - the hold note and the check-deposit staff note;
  - the lock, unlock, revoke and release dialogs;
  - every note this phase adds: reversal, approval, rejection, dispute actions, and the member's dispute description.

  A unit check that failed first refuses any other multi-line field in src/components. Phase-6b step 18 covers each new note field on phone.
- **c) Dev database order:** followed exactly as the prompt says: seed, the before snapshot, the full suite, single-spec and final walkthroughs (on their own database), then the after snapshot. See Seed and money snapshot.
- **d) PROGRESS.md** names STAFF-006, STAFF-008, STAFF-009, DISP-001, DISP-002 and AUD-001 (81 of 85). OPS-003 and OPS-005 are Phase 7; OPS-004 and MEM-010 stay dropped (a0cb0ce).

## Decisions (architecture.md §12, waiting for review)
- **D75** Reversals.
- **D76** Member disputes.
- **D77** Dispute resolution by staff, with the shortfall written off to DISPUTE_LOSS. This refines E9, as the prompt says.
- **D78** The audit log viewer.
- **D79** Full audit coverage (§9.1).
- **D80** No balance editing anywhere.
- **D81** DISPUTE_PROVISIONAL and DISPUTE_LOSS.
- **Worked examples:** E8 and E9 rewritten (their old short text kept and marked replaced). E18 and E19 are new; neither number existed before.

**Where I read the docs differently from the prompt, or added to it:**
- **The owner's two answers (2026-12-20), asked before building:**
  - A resolved dispute, either way, also blocks a reversal (`dispute_resolved`); a withdrawn one doesn't.
  - "One open dispute per entry" became **one per entry for good**, a withdrawn one excepted: a resolved dispute ends the matter.
- **A dispute on a journal later returned:** a dispute can be opened only once an `ach_out` or `billpay` has no step left to come (its return day passed, `completedAt` set). So a disputed journal is never returned later, and no rule is needed for that case. "Pending" and "came back" are defined per type in D76.
- **The balance-editing allowed list (owner approved, 2026-12-20):** besides the hold's `amountCents` (D69), the check-deposit approval's request field is `amountCents`, stored as `reviewedAmountCents` (D66). The staff history's search filters `minCents` and `maxCents` are reads (D68). The prompt named only the stored field and the hold.
- **The staff answer allowed list (owner approved, 2026-12-20):** /staff/me's navigation flags `tools.reversals`, `tools.approveReversals`, `tools.disputes`, `tools.audit`.
- **Added while building the screens, without asking (please review):**
  - `/staff/audit/actors` also answers `actions` (each action's value and words), so the Action filter shows words that live only on the server. The audit test's allowed fields gained `actions`, `actions.value` and `actions.words` for this new endpoint, proven with every action listed once. It is an addition for a new answer, not a widening of an older one, but I am naming it in case you count it as one.
- **SAFE-008:** the prompt says "only the ledger and account services write balances"; the code and D80 say the ledger and hold services (holds change `holdsCents`). Nothing changed there: SAFE-008 and its allowed lists stay as they were.
- **"The three dispute actions" in the money-route list:** there are two staff routes. Provisional credit is one, and resolve takes both outcomes, so the list has two dispute routes covering all three actions.
- **Staff public ids:** staff get a random `publicId`, so the audit actor filter never carries a database id. Older staff get one from `npm run seed` and at their next sign-in, as D68 did for members.

## Packages
None added. gitleaks stays a tool on the Mac (8.30.1), not an npm package.

## Unit and API tests (on 84c6981)
- **2,519 of 2,519 pass** (134 files): 1,013 unit and 1,506 API, in 1,776 s. That is up from 2,142 at the end of 6A. The suite's runner took the dev money snapshot before and after, and they matched ("Money snapshots match: the seeded money is untouched.").
- **On 747d9cf, before the final set:** 2,518 of 2,518 passed (134 files, 1,013 unit and 1,505 API) in 1,768 s, with the money snapshot matching.
- Each new route is tested for:
  - success;
  - an unknown field;
  - not signed in;
  - a member token on staff routes and a staff token on member routes;
  - each staff role, allowed and refused;
  - CSRF and origin;
  - another member's data (404);
  - the rate limit;
  - a made-up public id.
- Every field of every new staff answer is checked against its allowed list.
- **Earlier in the phase:** a full run on the AUD-001 code had 2,430 passed and 4 failed. All four were stale expectations from earlier 6B commits (ledger:verify account counts, D81) and were fixed in 48ce9dd. Each changed file was rerun alone and passed.

## Concurrency tests (all pass)
- Two reversal requests for one journal at once: exactly one reversal.
- Approve twice at once: one posts, the other 409 `request_not_pending`.
- Approve against reject: exactly one wins.
- Approve against the requester's cancel: exactly one wins.
- Approve against the approver's role change, and against the requester's role change: refused, or posted before the change, never half way.
- A reversal against the member draining the debited account: available never below zero, and exactly one of the two goes through when the money covers only one.
- A reversal against a new dispute on the same journal: both write `journal_claims`, so exactly one stands.
- Two disputes on one entry at once: exactly one.
- Provisional credit twice: exactly one.
- Resolve twice: exactly one.
- Resolve for the member against resolve for the credit union: exactly one.
- Resolve for the credit union against the member spending the credit: available never below zero; the shortfall matches what was left.
- Provisional credit against the member's own transfer: one starts over, and available is never below zero.
- Withdraw against provisional credit: exactly one.

**A failure after each write (D33):** request, approve, reject and cancel of a reversal; submit and withdraw of a dispute; provisional credit; and resolve both ways. Each is stopped after each of its writes in turn. Nothing is left behind, the ledger stays clean, and the next try finishes it (tests/api/staff/reversal-dispute-failures.test.ts).

**Random sequence:** the fixed-seed property test over 14 months, with its own 6B seed 20261222, now adds reversals at once and with a second approver, rejections, refusals for short accounts, and fee disputes of every outcome, a shortfall included. Its tally: 16 reversals at once, 15 approved, 2 rejected, 6 refused short, 7 fee disputes, 1 shortfall.
- ledger:verify ran after each day.
- No member account and no available balance went below zero.
- DISPUTE_PROVISIONAL is back to zero whenever no dispute is open.
- The test's first runs found the "every kind happened" check unmet, because fees depend on balances. The fix was to keep big transfers and reversals to two members; no balance check was loosened.

**Older ones** (ledger, transfers, cards, interest, fees, certificates, check deposits, holds, locks) still pass.

## E8, E9, E18 and E19 (API tests, field by field)
**E8** (tests/api/staff/reversals.test.ts): a $300.00 member-to-member transfer J. CA (sender) holds 70000 and CB (receiver) 80000.
- The quote: total 30000, posts at once. The effect: CB 80000 → 50000, CA 70000 → 100000.
- A teller reverses it with reason `posted_in_error`:
  - journal `reversal`, key `reversal:<J>`, `reversesJournalId` J;
  - CB debit 30000 → 50000, CA credit 30000 → 100000;
  - R `posted` with `debits` [{CB, 30000, 80000}];
  - audit `reversal.posted` and `ledger.journal.posted`;
  - "Transaction reversed" to both members, and an email to B.
- Again: 409 `already_reversed`. With the same key: the first answer, nothing moves.
- With only 20000 available on CB: 422 `insufficient_funds` with "Checking ••••XXXX has only $200.00 available. Place a hold or contact the member. Nothing moved."
- The limits and D47 are unchanged, and ledger:verify passes after each step.

**E9** (tests/api/disputes/disputes.test.ts): a $60.00 bill payment dated 2027-03-09. C holds 50000.
- Submitted on 2027-03-20 with `not_received` and 6000: D `submitted`, slot 1, "Dispute received", no money.
- A second dispute: 409 `already_disputed`.
- Provisional credit: DISPUTE_PROVISIONAL debit 6000, C credit 6000 → C 56000.
- Resolved for the member: DISPUTE_LOSS debit 6000, DISPUTE_PROVISIONAL credit 6000, C unchanged at 56000.
- Without provisional credit: DISPUTE_LOSS debit 6000, C credit 6000.
- For the credit union without provisional credit: no journal.
- With provisional credit: C debit 6000, DISPUTE_PROVISIONAL credit 6000, `takenBackCents` 6000, shortfall 0.

**E18** (tests/api/staff/reversals.test.ts): a $1,200.00 own transfer. C holds 100000 and S 220000.
- A1 requests: 202, R `pending` (revision 0). Nothing moves.
- A1 approves: 403 `requester_cannot_approve`, audited. A teller: 403.
- A2 approves: S debit 120000 → 100000, C credit 120000 → 220000. R `posted` with `approvedBy` A2 and `debits` [{S, 120000, 220000}].
- With only 100000 available: 422 naming $1,000.00, and R stays pending.
- Rejected, and cancelled, as written.

**E19** (tests/api/disputes/disputes.test.ts):
- C holds 2000. Provisional credit 6000 → C 8000.
- The member moves 4500 → C 3500.
- Resolved for the credit union: C debit 3500, DISPUTE_LOSS debit 2500, DISPUTE_PROVISIONAL credit 6000.
- C 0, `takenBackCents` 3500, `shortfallCents` 2500. The staff page shows "Shortfall written off $25.00".
- With a staff hold of 1000: taken back 2500, shortfall 3500.
- With nothing available: DISPUTE_LOSS debit 6000, DISPUTE_PROVISIONAL credit 6000.
- DISPUTE_PROVISIONAL is back to 0 and DISPUTE_LOSS is 2500 higher.

## Reversible and disputable types, as built
**Reversible: whole posted journals of `internal_transfer`, `p2p_transfer` and `fee`.** Each is made by a member's own action or by a monthly fee, and only the ledger records it, so reversing the journal keeps every other record true.

**Not reversible, with the reason in the refusal (`not_reversible`, 422) and on the page:**
- `opening_deposit`: the starting funds (D34).
- `ach_out`, `ach_in`, `ach_settlement`, `ach_return`, `billpay`, `billpay_settlement`, `billpay_return`: they have their own return flow (D50, D53).
- `check_deposit`, `check_collection`: there are no returned checks (D65).
- `interest`, `certificate_open`, `certificate_penalty`, `certificate_payout`: their records and `closedThrough` would no longer match.
- `overdraft_protection` on its own: it belongs to the transfer that needed it. Reversing that transfer leaves the protection transfer in place.
- `reversal` and the `dispute_*` journals.

**Also refused:** `already_reversed`, `reversal_pending`, `dispute_open`, `dispute_resolved`.

**Disputable: a posted debit on the member's own account of type `p2p_transfer` (sent), `ach_out`, `billpay` or `fee`, within 60 calendar days.** These are the debits a member might not recognise or may want back.

**Not disputable:**
- own transfers, money received and holds;
- an `ach_out` or `billpay` with a step still to come;
- money that came back (returned, or reversed);
- an entry that already has a dispute that counts;
- an entry older than 60 days.

## Audit coverage (AUD-001)
- **The table (architecture.md §9.1):** 118 route methods in 109 route files, and 12 jobs. Each row lists the actions written on success and on each kind of refusal (rate-limited requests excepted, D45). Together the rows name **122 distinct audit actions** (of the 130 in the enum). The other 8: `seed.member.created`, `seed.member.last_name_corrected` and `seed.staff.created` are written only by `npm run seed`, and `notification.linked` only by the seed's backfill (none is a route or a job). `certificate.refused` and `check_deposit.refused` have words but no code writes them (refusals of those requests are `transfer.refused` and the check-deposit actions in their rows). `schedule.finished` and `transfer.billpay.cancelled` were in no row although code writes them: found while writing this report and fixed in 84c6981 (see below), so they are among the 122.
- **The coverage test** (tests/api/audit/coverage.test.ts, 137 tests since 84c6981) fails for any route, method or job missing from the table, and for any table action that no code writes. For every row it makes the request, refused ones included, or runs the job. It then checks the record:
  - actor type, id and role for staff;
  - outcome, target and `at`;
  - ip, user agent, requestId and sessionId for requests;
  - the trigger for jobs.
- **The scan** of every audit record those tests wrote, and of everything a member sees, found **0 leaks**: no password, code, token, PIN, full account number, unmasked email or staff note text. Planted mistakes are caught.
- **The hash chain** is intact after the whole suite (ledger:verify).
- **Found while writing this report, fixed in 84c6981:** the coverage test checked that every action in the table is written by code, but not the other way round. Two actions written by code were in no row:
  - `schedule.finished`, written when the `schedules` job runs a schedule's last date and when `POST /api/v1/schedules/[id]/skip` skips it;
  - `transfer.billpay.cancelled`, written when `POST /api/v1/transfers/[reference]/cancel` cancels a bill payment.
  
  Both records were always written in full (actor, session, target and the rest). Only the table, and so the per-row proof, left them out. The fix:
  - A new check fails for any action the application's code (src/) writes that no row names. It failed first with exactly these two. The seed's own actions are excepted: they live in scripts/ or the seed's backfill, not in a route or a job.
  - The three rows now name the two actions.
  - Their cases now skip a one-time schedule's only date, run one in the job, and cancel a bill payment.
  - The jobs case's one-time schedule had been refused all along, because it was sent with `monthDay` and `end`, which a one-time schedule doesn't take. So that case never finished a schedule, and its row passed without `schedule.finished`. The case now sends a valid one-time schedule.
  - The coverage file now has 137 tests, 1 more than the 136 above.

## No balance editing (STAFF-009)
- **The schema scan** (tests/api/routes/staff-balance-fields.test.ts) reads every staff route's request schema from the validator it really calls, at every depth. No field is named like `balance`, `holds`, `version` or `closedThrough`. The amount fields allowed are:
  - the hold's `amountCents` (D69);
  - the check-deposit approval's `amountCents`, stored as `reviewedAmountCents` (D66);
  - the staff history's `minCents` and `maxCents` (search filters, a read, D68).
- **The money-route test:** the staff routes that reach `ledgerService.post` or `reverse`, or place or end a hold, are exactly:
  - check deposit approve;
  - hold place and release;
  - reversal request (posts under the threshold) and approve;
  - dispute provisional credit and resolve (one route, both outcomes).
- **SAFE-008** is unchanged, and no allowed list widened.
- **Walkthrough step 17:** every staff page for each role, with every input checked against the page's allowed list. A staff request carrying `balanceCents` is refused as an unknown field.

## ledger:verify
**Test database:**
```
ledger:verify stallioncrestcu_test: OK (accounts 0, journals 0, entries 0, activeHolds 0, transfers 0, usageRecords 0, auditRecords 0, cards 0, moneyNotifications 0, certificates 0, checkDeposits 0, staffHolds 0, reversals 0, disputes 0)
```

**Dev database** (the two notes are the seeded savings accounts' days waiting for interest-accrual, which never runs on dev; not a failure):
```
  · Account ••••7455 (savings): 5 day(s) waiting for interest-accrual
  · Account ••••0077 (savings): 5 day(s) waiting for interest-accrual
ledger:verify stallioncrestcu_dev: OK (accounts 13, journals 4, entries 8, activeHolds 0, transfers 0, usageRecords 0, auditRecords 23, cards 2, moneyNotifications 0, certificates 0, checkDeposits 0, staffHolds 0, reversals 0, disputes 0)
```

**Walkthrough database,** after each run (a failed verify fails the run):
- prod-phone:
  ```
  ledger:verify stallioncrestcu_walkthrough: OK (accounts 152, journals 1770, entries 3541, activeHolds 2, transfers 183, usageRecords 70, auditRecords 4644, cards 72, moneyNotifications 1453, certificates 7, checkDeposits 9, staffHolds 8, reversals 4, disputes 7)
  ```
- prod-desktop: the same.

**Planted mistakes, each caught:** 15 for reversals (tests/api/staff/reversal-verify.test.ts) and 18 for disputes (tests/api/disputes/verify.test.ts). The unique indexes also refuse a journal reversed twice and two disputes of one entry.

## Secrets check
- `npm run secrets:check` at the end of the phase (before the commit that adds this report): **193 commits scanned, about 14.04 MB, no leaks found**.
- Every commit of this phase went through the pre-commit hook (gitleaks); none used `--no-verify`, and none has an author or Co-Authored-By trailer.
- Both new results folders (this set, and the first set kept as a record) were searched before committing them: no email address, local folder path, token, cookie, session id, connection string or long number. Neither has check images, CSV or PDF files.

## Walkthroughs: final set
- **Folder:** `docs/qa/2026-12-20T20-43-04-793Z-phase-6b/`.
- **Conditions:** production build only, full network speed, a reset walkthrough database, commit 174a857.
- **Before it ran:** the owner was told to keep the Mac plugged in with the lid open (about 1 hour 50).

Counted from the results files in this folder (one per run and spec). Steps that did not run count as failed. The production build only, phone and desktop (owner decision 2026-12-18).

| Run | Mode | Network | Viewport | Started | Ended | Steps planned | Run | Passed | Failed | Not run | Console errors | CSP violations | Page headers checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| prod-phone 1A | production build | no throttling | 390×844 | 2026-12-20T20:43:31.413Z | 2026-12-20T20:47:44.955Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-phone 1B | production build | no throttling | 390×844 | 2026-12-20T20:47:47.974Z | 2026-12-20T20:52:10.010Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-phone 2 | production build | no throttling | 390×844 | 2026-12-20T20:52:13.914Z | 2026-12-20T20:58:15.048Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-phone 3 | production build | no throttling | 390×844 | 2026-12-20T20:58:19.171Z | 2026-12-20T21:01:10.790Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-phone 4A | production build | no throttling | 390×844 | 2026-12-20T21:01:14.504Z | 2026-12-20T21:05:35.066Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-phone 4B | production build | no throttling | 390×844 | 2026-12-20T21:05:38.867Z | 2026-12-20T21:10:16.116Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-phone 5A | production build | no throttling | 390×844 | 2026-12-20T21:10:19.918Z | 2026-12-20T21:17:56.798Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |
| prod-phone 5B | production build | no throttling | 390×844 | 2026-12-20T21:18:00.746Z | 2026-12-20T21:27:31.280Z | 19 | 19 | 19 | 0 | 0 | 0 | 0 | 82 |
| prod-phone 6A | production build | no throttling | 390×844 | 2026-12-20T21:27:33.663Z | 2026-12-20T21:31:10.657Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 69 |
| prod-phone 6B | production build | no throttling | 390×844 | 2026-12-20T21:31:13.401Z | 2026-12-20T21:38:19.263Z | 20 | 20 | 20 | 0 | 0 | 0 | 0 | 136 |
| prod-desktop 1A | production build | no throttling | 1440×900 | 2026-12-20T21:38:30.608Z | 2026-12-20T21:43:25.050Z | 31 | 31 | 31 | 0 | 0 | 0 | 0 | 62 |
| prod-desktop 1B | production build | no throttling | 1440×900 | 2026-12-20T21:43:28.979Z | 2026-12-20T21:47:39.967Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 84 |
| prod-desktop 2 | production build | no throttling | 1440×900 | 2026-12-20T21:47:44.132Z | 2026-12-20T21:53:45.897Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 72 |
| prod-desktop 3 | production build | no throttling | 1440×900 | 2026-12-20T21:53:50.225Z | 2026-12-20T21:56:41.649Z | 22 | 22 | 22 | 0 | 0 | 0 | 0 | 27 |
| prod-desktop 4A | production build | no throttling | 1440×900 | 2026-12-20T21:56:45.595Z | 2026-12-20T22:01:11.809Z | 24 | 24 | 24 | 0 | 0 | 0 | 0 | 57 |
| prod-desktop 4B | production build | no throttling | 1440×900 | 2026-12-20T22:01:15.931Z | 2026-12-20T22:05:54.586Z | 23 | 23 | 23 | 0 | 0 | 0 | 0 | 31 |
| prod-desktop 5A | production build | no throttling | 1440×900 | 2026-12-20T22:05:58.695Z | 2026-12-20T22:13:41.495Z | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 63 |
| prod-desktop 5B | production build | no throttling | 1440×900 | 2026-12-20T22:13:45.574Z | 2026-12-20T22:23:21.784Z | 19 | 19 | 19 | 0 | 0 | 0 | 0 | 82 |
| prod-desktop 6A | production build | no throttling | 1440×900 | 2026-12-20T22:23:24.149Z | 2026-12-20T22:27:02.360Z | 18 | 18 | 18 | 0 | 0 | 0 | 0 | 69 |
| prod-desktop 6B | production build | no throttling | 1440×900 | 2026-12-20T22:27:04.844Z | 2026-12-20T22:34:10.099Z | 20 | 20 | 20 | 0 | 0 | 0 | 0 | 136 |

**In all:** 2 runs × 10 specs, **418 of 418 steps passed** (209 per run), with 0 failed, 0 not run, 0 console errors and 0 CSP violations, counted from the 20 results files (recounted from their steps). Each run's expected 4xx answers are listed in README.md, as before, and the one page broken on purpose (2: the error page) logs 1 console error per run, listed apart as in earlier phases. The set took 1 hour 51 minutes (20:43 to 22:34 UTC).

**A server line in the log, not a failure:** during prod-phone 1A's "writes from another origin are refused" step the Next server printed `Error: aborted` (`ECONNRESET`, an uncaught exception from Node's HTTP server when the browser closed a request's connection). The step passed, the browser logged nothing, and the server kept serving every later step. It is the server's own log of a dropped connection; I didn't change anything for it.

**The 6B steps:**
1. A teller sees Members, Check deposits and Reversals, with no Disputes and no Audit log, and the audit API refuses them.
2. A teller reverses a $40.00 member-to-member transfer through the confirm dialog, and a double press reverses once. Both members see the reversal in their history with the right running balance, and a notification. The original row says "Reversed".
3. There is no second reversal, and the API answers `already_reversed`.
4. A reversal is refused when the debited account is short, and the available amount is named.
5. A transfer to another bank, a check deposit, interest and a certificate journal offer no reversal, and the API answers `not_reversible`.
6. A teller's $1,200.00 request stays pending and nothing moves. The teller has no approve control, and the API refuses.
7. Compliance admin A approves it, and the member sees it and is notified.
8. A cannot approve their own $1,500.00 request (`requester_cannot_approve`). B rejects it, and nothing moves.
9. A member disputes a bill payment and gets a reference, a notification and an email. The row says "Disputed", and a second dispute is refused. A debit older than 60 days and an own transfer offer no dispute.
10. Withdraw.
11. Provisional credit is posted from the queue (with its count), and a double press posts once.
12. Resolved for the member.
13. Resolved for the credit union after the member spent part of the credit: the shortfall is written off and shown, and the balance never goes below zero.
14. Resolved for the member without provisional credit.
15. A reversal of a disputed journal is refused (`dispute_open`), and so is a dispute on a reversed journal.
16. The audit log: support see their own actions, and another actor is refused. A compliance admin filters by member, action, date and outcome, and opens the detail. The views appear in the log.
17. Every staff page for each role is checked against its input allowed list, and `balanceCents` is refused.
18. Keyboard only on phone through a reversal, an approval, a dispute, a resolution and the audit filters, with every note field fully in view.
19. 320 px with the longest name and the largest amounts.
20. After sign-out nothing shows, a member token can't open staff pages or routes, and another member's dispute through a made-up id is not found.

## Fixes found while walking through
The failing walkthrough step or unit test was the failing test for each fix.

| Commit | Fix | Test |
|---|---|---|
| 0042d7d | The client's `NotificationLinkType` had no `dispute`, so the dispute notifications had no "View the dispute" link | the enum mirror unit test (failed first) |
| 5407a1d | On a phone the window widened past 390 px. The cause was the dispute headings, a reversal entry's member name and the audit detail's request id and session, which could not wrap (the `.tabular` class keeps text on one line) | 6B step 19 (320 px) |

## Changed, removed or loosened steps and tests
**Walkthrough steps:**
- **6A, the 320 px step (307f699):** it searches the whole last name "Van der Westhuizen-Okonkwo" again instead of "Van". This makes it stricter.
- **6A, the support step (747d9cf):** support now sees Home, Members **and the Audit log** (D78; the prompt gives support the Audit log). The step's name says so. It is changed, not loosened: the list is exact.
- **1B, the staff home step (747d9cf):** the allowed links on the staff home cards gain `/staff/reversals`, `/staff/disputes` and `/staff/audit`, the role's new tools. Any other link still fails.
- No other step of the older specs was changed, removed or loosened.

**Harness changes:**
- `scripts/walkthrough.ts` gains spec 6b and makes it the default phase.
- `tests/walkthrough/support.ts`: `/reversals/[id]` and `/disputes/[id]` are grouped in the results (`/reversals/quote`, `/reversals/new` and `/disputes/quote` stay as they are).
- **Stricter:** the design check also counts a phone window that has widened past the screen as sideways overflow. Phone emulation widens `innerWidth` instead of scrolling, which a scrollWidth check misses. This is what found 5407a1d.

**Tests changed on purpose in 6B:**
- **dafd84a:**
  - The transfers property test reverses through the staff service.
  - Direct ledger reversals in the ledger-level tests count as direct postings, with no request.
  - money-routes.test lists the four staff money routes and holds the member dispute submit and withdraw routes to every check by name.
- **251fbc3:**
  - The staff `/me` tools answer.
  - The staff answer allowed fields gain the history marks (`reversedBy`, `reverses`, the dispute that counts, whether Reverse transaction is offered).
  - The route-guard scan accepts a list of named permissions (`requireStaff` takes one or a list).
- **48ce9dd:**
  - ledger:verify's account counts go from 9 to 11 and from 47 to 49 (D81), and it reports reversals and disputes.
  - The staff answer allowed list gains /staff/me's four navigation flags (owner approved).
- **02eb48f:** the audit test's allowed fields gain `actions`, `actions.value` and `actions.words`, for the new actors answer (see Decisions).
- **84c6981:** the audit coverage test gains the reverse check; its schedule skip, transfer cancel and schedules-job cases do more (see Audit coverage); the §9.1 table's three rows name the two missing actions. This makes the test stricter.
- No test was removed or loosened.

## Design checks
- They ran on every page and state of every step, at phone (390×844) and desktop (1440×900). 320 px is checked inside the narrow steps (6B step 19: the reversal form and confirm, Reversals, one request, the Disputes queue and one dispute, the Audit log and its detail, the member's dispute form, Disputes and one dispute, with the 6A long name and $99,999,999.99).
- **prod-phone:** 483 page states (80 from 6B), 6,246 targets, 2,874 amounts.
- **prod-desktop:** 482 page states (80 from 6B), 6,260 targets, 2,873 amounts.
- **Every one:** axe 0, 0 targets under 48 px, 0 clipped amounts, 0 under the floating button, the footer line never covered, 0 behind the bottom navigation, 0 safeguard problems ("demo" and others) and 0 px sideways scroll (now also counting a phone window widened past the screen).
- **Also checked in the 6B steps:** the emails (Transaction reversed, Dispute received, Provisional credit, resolved in your favor, Dispute closed) end with the footer line and contain no "demo"; the member never sees a staff note or a reason code; staff pages show masked accounts and Member numbers.
- No tablet checks: owner decision 2026-12-18.

## Seed and money snapshot (dev database)
- **Seed** (`npm run seed`, 2026-12-20, first):
  - Members 1 and 2 were already present, with profiles unchanged. Checking ••••6517 has $5,000.00 and savings ••••7455 $10,000.00; checking ••••5686 has $5,000.00 and savings ••••0077 $10,000.00.
  - The 3 staff (compliance_admin, teller, support) were present, with "staff id issued" (their `publicId`, D78).
  - The seed adds no reversals, disputes, holds or locks. The third, hand-made member was left alone.
- **Before** (after the seed, before any test):
  - stallioncrestcu_dev: 4 journals, 8 ledger entries, 13 accounts, and 0 holds, transfers, limit records, linked accounts, payees, schedules, schedule dates, job runs, interest accruals, interest postings and fee decisions. 2 cards.
  - Members' accounts hold $30,000.00 in all. Latest journal 6b215ba9a4e5445cff15d911, content **fa3b9cb1679529e7**.
- **After the suite:** the same, content fa3b9cb1679529e7 ("Money snapshots match: the seeded money is untouched.").
- **After the final walkthrough set:** `npm run money:snapshot` after the set: the same, content **fa3b9cb1679529e7**. The suite run again on 84c6981 afterwards (see Unit and API tests) took and compared its own before and after: the same, content **fa3b9cb1679529e7**, "Money snapshots match: the seeded money is untouched." So the dev money was untouched from the seed through every test and walkthrough run of 6B.
- **The dev account count is 13** (11 at the end of 6A): 4 member accounts and 9 internal ones, DISPUTE_PROVISIONAL and DISPUTE_LOSS among them at $0.00 (D81), made by the ledger's own setup on dev before the before snapshot, with no money moved. The content hash is the same as at the end of 5B and 6A because it covers journals, entries, holds, transfers and the other money records, not the accounts collection.
- No job ran on the dev database. The walkthroughs use their own database.

## Features
- **Now passing:** STAFF-006, STAFF-008, STAFF-009, DISP-001, DISP-002 and AUD-001. Each description is met whole by tests and steps that passed. AUD-001's phase field stays 1, and the others stay 6.
- **81 of 85** pass. OPS-003 and OPS-005 are Phase 7; OPS-004 and MEM-010 are dropped.
- No entry was reworded or deleted, and no phase field was changed.

## Earlier walkthrough runs in this phase
**6B alone, on the production build (test-results/ only, not kept):** the runs while building found these, each fixed before the next run:
- **Spec causes:**
  - The nav link's accessible name includes its count.
  - Audit records use the real time, not the money clock, so the date filter must use today's New York date.
  - Step 4's quote is already not reversible when the account is short, so the step now opens the form first and drains the account before confirming.
  - A pending request answers 202, not 201.
  - The audit outcome filter persisted into the next check.
  - Clear raced the date typing.
- **Real fixes:** the 320 px window widening (5407a1d) and the dispute notification link (0042d7d).
- The last single runs passed: phone 20 of 20 and desktop 20 of 20, with ledger:verify OK.

**First final set, on 747d9cf** (`docs/qa/2026-12-20T19-50-08-417Z-phase-6b/`, kept as a record, stopped during prod-phone):
- 6B step 1 failed: the teller's Check deposits link was matched as `^Check deposits`, but a full run has checks waiting from 5B, so the name reads "4Check deposits, 4 waiting".
- Step 15 failed as a consequence (it needs the teller's tab).
- Every earlier spec in that run passed.
- I stopped the set, fixed the match in 174a857 (a spec change only) and started the final set again from a reset database.

## Skipped, partial or unproven
- **The walkthroughs ran on 174a857 and the unit and API tests on 84c6981.** The difference is the walkthrough spec's link match (174a857) and the §9.1 table with its coverage test (84c6981): no application code.
- **A URL with a trailing slash** (for example `/staff/reversals/`) gets Next's redirect without the app's security headers. I saw it when an id in a test was empty. It is the framework's redirect before the proxy, it is not fixed, and it is not new in 6B. **Open for Phase 7.**
- **Real email:** Resend sending is unproven until Phase 7, and the walkthrough reads the emails the app prints. sharp on the host is a Phase 7 item too.
- **Still open from earlier phases:** the 1A 05:40 dev-phone timeout has no proven cause. No page-load wait failed in this phase; it didn't come back.
