# Presenting Tavrenholt on Monday 2026-12-28

For the owner. Times are New York time (ET) unless said otherwise. The live address is still to be confirmed: it is written in README.md once the hosting and the domain are bought.

## 1. Dates to keep before Monday

The jobs run every few minutes on the host, so each step happens at the first run on or after its time. Business days are Monday to Friday without Federal Reserve holidays. Friday 2026-12-25 is a holiday, so the business days left are Tue 22, Wed 23, Thu 24 and Mon 28. The cut-off is 4:00 PM ET. These dates were computed with the app's own business calendar.

| To show on Monday | Submit on the live site by | What it will show |
|---|---|---|
| A transfer to another bank, finished (posted) | **Thursday 2026-12-24, 3:59 PM ET** (the last day). Safer: Wednesday 2026-12-23, 3:59 PM ET | sent on 2026-12-23 → posted Thu 24; sent on 2026-12-24 → posted Mon 28 at the first job run after midnight |
| A transfer to another bank that came back (Tarnwick Bank, account ending 9083) | **Wednesday 2026-12-23, 3:59 PM ET** | posted Thu 24, returned Mon 28 at the first run after midnight, with an alert and an email |
| Money brought in from another bank | Wednesday 2026-12-23, 3:59 PM ET | in the account on Thu 24, held until Tue 29: on Monday it shows the hold, which is worth showing. It can't be free of the hold by Monday unless it was sent on Tuesday 2026-12-22 before 4:00 PM ET |
| A check deposit, approved by staff | approved by Wednesday 2026-12-23, 4:59 PM ET | the first $275.00 available Thu 24, the rest and the collection on Mon 28 |
| A bill payment, delivered | Wednesday 2026-12-23, 3:59 PM ET (latest Thursday 24, 3:59 PM ET) | delivered on the next business day |
| A share certificate | any time | opens at once; a month's interest shows only after the month's end |

Anything sent after 4:00 PM ET on Thursday 2026-12-24 belongs to Monday 2026-12-28 and is still "processing" during the presentation.

Before submitting, make sure the jobs are running on the host: cPanel's Cron Jobs page shows the job, and its newest `job_runs` record (in Atlas's Data Explorer, collection `job_runs`) is only a few minutes old. Without the cron job nothing moves.

There is no reset in production (owner, 2026-12-25): the reset command stays in the code but is never used, isn't on the server and has no schedule, so what you prepare on the live site stays.

## 2. Open the site the day before and an hour before

- **Sunday 2026-12-27:** open the live site, sign in as the member and as a Manager, and look at the accounts. Atlas pauses a free cluster only after 60 days without any connection, so this only proves the connection still works. It also shows whether a browser now warns about the domain (section 5).
- **Monday, an hour before:** open the home page and sign in once. Passenger stops the app when nobody has visited for a while, and the first visit after that takes several seconds while it starts again. Have the codes' inbox open in another tab: sign-in sends a code by email.
- Keep the laptop backup (section 4) ready to start, with Docker Desktop already running.

## 3. The order to show things in

1. The home page on a phone-sized window, then the footer line: "Student project. Not a real financial institution."
2. Open a membership with your real email and made-up details: a specimen Social Security number such as 123-45-6789, a 555-01xx phone. The code arrives by email. Set up two-factor.
3. The new member's dashboard: checking, savings, the card.
4. As a teller in the staff console, deposit cash to that member (under $1,000.00, so no second Manager is needed). Back as the member, the deposit shows in the history.
5. A transfer between the member's own accounts, and the activity with its details.
6. The transfers with other banks that were prepared (section 1): one posted, one returned, one held. Explain the business days and the holiday.
7. Open a share certificate.
8. A check deposit: get the check, deposit it, then approve it in the staff console as a teller.
9. The staff side: member search, the audit log (every staff read and change is recorded), a reversal asked for by a teller and approved by a Manager, and cash of $1,000.00 or more needing a second Manager.
10. A statement, printed, with the footer line on it.
11. The engineering: the double-entry ledger in integer cents, `ledger:verify`, the walkthrough reports in `docs/qa`, and docs/INTEGRATION.md for what a real institution would connect.

## 4. The backup: the laptop's production build

Use it if the site, the host or the network fails. It runs on the laptop's own database, with the two seeded members and the staff. Emails, including the codes, are printed in the terminal, not sent.

```bash
cd ~/Desktop/opulence_works/personal/ODB/full_stack/stallioncrestcu
open -a Docker                  # wait until Docker Desktop says it is running
./init.sh --prod                # starts MongoDB, builds, and runs the production server
```

Then open http://localhost:3000 in the browser. Sign in with the seeded member's email and password from your `.env.local`; the code appears in the terminal window where `./init.sh --prod` runs. The build takes a few minutes. Do it once on Sunday to be sure, then stop it with Ctrl+C.

The laptop backup has no network transfers posting on their own: jobs never run on the laptop's development database. Show those steps on the live site, or from screenshots taken there before Monday.

## 5. If a browser shows a safety warning

A new domain with a sign-in page that looks like a bank's is exactly what browser safety checks look for, so a warning such as "Deceptive site ahead" is possible. What to say:

> "The domain is a few days old and the page looks like a bank's sign-in, which is what this check looks for. It's a student project: no real money, the footer on every page says so, and search engines are told not to list it. I've asked for a review."

What to do, as early as possible, not during the presentation: request a review through Google Search Console for the domain, and switch to the laptop backup if the warning is still there on Monday.
