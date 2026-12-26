# Design system: Tavren Holt

**Renamed 2026-12-21 (owner, Phase 7C):** the product is **Tavren Holt** (short and full name alike, nothing after it), because other businesses online use names with "Stallion". Its logo is the T-and-coin mark of §15; the shield-shaped crest is gone. Where older text below quoted a removed wording, it is kept as it was.

Status: **approved by the owner 2026-12-15.** Light theme only until Phase 7 (D22): the dark tokens below are kept for later and are **not shipped**; there is no theme toggle.
Built with **MUI**, following **Material Design 3** principles (navigation by window size, FAB, snackbars, skeletons, 8 px grid, 48 px targets, a clear type scale, WCAG 2.1 AA), with our own brand, not the Google look.

UI reference: the owner's design **american-digital-bank** (`/Users/opulencedeveloper/Desktop/opulence_works/personal/ODB/full_stack/american-digital-bank/`, read only; Next 14 + Tailwind + shadcn/ui). We reuse its look and page structure, rebuilt in MUI. Its name ("American Horizon"), logo and photos are **not** reused.

---

## 1. What we reuse from the reference, and how it maps to MUI

**Phase 7A (owner, 2026-12-21):** the public pages and the auth pages now follow §13 (a second, outside design-language reference); the rows below for the public nav, landing hero, landing sections and login describe the look before Phase 7A. The member app and staff console rows are unchanged.

| Reference (file) | What it looks like | Tavren Holt in MUI |
|---|---|---|
| Colour tokens (`src/app/globals.css`) | Near-black primary `oklch(0.2 0 0)` ≈ #161616, blue secondary `oklch(0.55 0.15 264)` ≈ #436CC8, gold accent `oklch(0.75 0.15 85)` ≈ #D9A514, white surfaces, #F8F8F8 cards, light borders, 8 px radius | Same family, retuned for AA: navy primary #1B3A6B, blue secondary #3A55C4, gold tertiary #D9A92B (dark text only). See §2. |
| Public top nav (`components/navigation.tsx`) | Sticky, translucent white with blur, logo + name left, links with dropdowns centre, "Sign in" + gold CTA right, hamburger under `md` | `AppBar position="sticky"` (surface colour, bottom border), `Menu` dropdowns, gold `Button variant="contained" color="tertiary"` "Open an account"; under `md` a `Drawer` from the hamburger |
| Landing hero (`app/page.tsx`) | Full-height carousel with photos under a 60% dark overlay, 5–6xl white headline, gold CTA, dot indicators | Single hero (no auto-rotating carousel: motion), navy gradient + an abstract pattern (our own SVG), `displayMedium` headline, gold CTA; no stock photos |
| Landing sections | Gold stats band, "What we offer" cards with images, CTA band, support centre, exchange rates, footer | Stats band on `tertiaryContainer`; product `Card`s (checking, savings, certificate, transfers, cards) with icons instead of photos; how-it-works steps; FAQ (`Accordion`); footer. Exchange rates dropped (no real-looking market data). |
| Login (`app/login/page.tsx`) | Full-screen gradient primary→secondary→gold; two columns on `lg`: left brand (logo, "Welcome Back", three trust icons), right white card with form; 48 px inputs, show/hide password, "remember me", "Forgot password?", full-width blue button, divider "New to …?", outline "Create account" | **Split-screen auth layout** (§8): left brand panel on navy→blue gradient (no gold: white on gold fails contrast), right form panel on surface; 48 px+ inputs, show/hide password `IconButton`, "Forgot password?" link, full-width primary button, divider, outlined "Open an account" |
| Register (`app/register/page.tsx`) | Long multi-step form | MUI `Stepper` (horizontal on desktop, vertical/progress text on phone): 1 Your details (fake), 2 Contact (fake), 3 Password, 4 Review. One line at the top asks for made-up details only |
| Dashboard shell (`components/dashboard-sidebar.tsx`) | 256 px sidebar: logo + name, user block (avatar, name, email), icon nav items (active = blue fill), sign-out at bottom; top bar with menu toggle, page title, bell with badge, avatar dropdown; content padding 24 px | Same structure with MD3 navigation per breakpoint (§7): permanent `Drawer` 280 px on desktop, `NavigationRail` (custom, 80 px) on tablet, bottom `BottomNavigation` on phone; top `AppBar` with title, notifications `Badge`, account `Menu` |
| Dashboard home (`app/dashboard/page.tsx`) | Welcome line, gradient balance card (blue→gold, white text) with show/hide balance and quick actions, three summary cards, income/expense bar chart, recent transactions | Welcome line; **account cards** (one per account) with ledger and available balance, show/hide toggle kept; navy→blue gradient for the primary card only; quick actions (`Button`s + the FAB); income vs spending `@mui/x-charts` bar chart; recent activity list |
| Transactions (`app/dashboard/transactions/page.tsx`) | Search with icon, type and status selects, download button, table | `TextField` with search adornment, `Select` filters + date range, "Export CSV"; `Table` on desktop, `List` rows on phone; running balance column |
| Virtual card (`app/dashboard/virtual-card/page.tsx`) | Gradient card, mono number with wide tracking | Card face component: navy gradient, "•••• 4821", "Not valid for payment", status chip, freeze `Switch`, actions |
| Transfer pages (`domestic-transfer`, `wire-transfer`) | Single long forms | Stepper flow: details → review (amount, from, to, fees, delivery date) → done, with idempotent submit |
| Admin pages (`app/admin/...`) | Lists of users, pending approvals | Staff console in the same shell with its own nav items and a "STAFF" label in the app bar |
| Skeleton (`components/wireframe-loader.tsx`) | Full-page wireframe shown for a fixed 0.8–2 s | MUI `Skeleton` shaped like the content, shown **only while data loads** (no artificial delay) |
| Toasts (`sonner`, top-right) | | MUI `Snackbar` (bottom, above the nav bar) |
| Icons (lucide) | | `@mui/icons-material` (Rounded set) |
| Font (Geist Sans/Mono) | | Geist Sans via `next/font` (self-hosted), tabular figures for money |

## 2. Colour tokens

Token names are what `src/theme/tokens.ts` exports (MD3 role names). Contrast ratios computed with the WCAG 2.1 relative-luminance formula in Phase 0; Phase 1 adds a unit test that recomputes every pair below from `src/theme/tokens.ts`, and axe re-checks rendered pages in every walkthrough.

### Light

| Token | Hex | Use |
|---|---|---|
| `primary` | #1B3A6B | Main buttons, active nav, links in headings |
| `onPrimary` | #FFFFFF | Text/icons on primary |
| `primaryContainer` | #DCE5F7 | Selected nav item, chips, tonal buttons |
| `onPrimaryContainer` | #0E2448 | Text on primaryContainer |
| `secondary` | #3A55C4 | Links, focus ring, secondary buttons |
| `onSecondary` | #FFFFFF | |
| `tertiary` (gold) | #D9A92B | Marketing CTAs, highlights. **Dark text only.** |
| `onTertiary` | #2B2000 | |
| `tertiaryContainer` | #FFF0C7 | Stats band, info callouts |
| `onTertiaryContainer` | #3D2E00 | |
| `surface` | #FFFFFF | Page background |
| `surfaceContainer` | #F4F5F7 | Cards, side panels, nav rail/drawer |
| `onSurface` | #1A1C20 | Body text |
| `onSurfaceVariant` | #545964 | Secondary text, captions |
| `outline` | #767A84 | Input borders, dividers that carry meaning (≥ 3:1) |
| `outlineVariant` | #DADCE1 | Decorative dividers only |
| `error` / `onError` | #B3261E / #FFFFFF | Errors, destructive buttons |
| `success` | #1E6B3A | Credits, success states (always with an icon or sign) |
| `warning` | #8A5300 | Pending, holds |

| Pair | Ratio | AA (4.5 text / 3 UI) |
|---|---|---|
| onSurface on surface | 17.06 | ✓ |
| onSurface on surfaceContainer | 15.64 | ✓ |
| onSurfaceVariant on surface | 7.02 | ✓ |
| onSurfaceVariant on surfaceContainer | 6.44 | ✓ |
| onPrimary on primary | 11.27 | ✓ |
| onPrimaryContainer on primaryContainer | 12.16 | ✓ |
| secondary (link) on surface | 6.41 | ✓ |
| secondary (link) on surfaceContainer | 5.88 | ✓ |
| onSecondary on secondary | 6.41 | ✓ |
| onTertiary on tertiary (gold) | 7.38 | ✓ |
| onTertiaryContainer on tertiaryContainer | 11.67 | ✓ |
| error on surface / onError on error | 6.54 | ✓ |
| success on surface | 6.52 | ✓ |
| warning on surface | 6.33 | ✓ |
| outline on surface (UI) | 4.30 | ✓ (≥ 3) |
| outline on surfaceContainer (UI) | 3.94 | ✓ (≥ 3) |
| focus ring (secondary) on surface | 6.41 | ✓ (≥ 3) |

### Dark (not shipped; Phase 7 option)

Kept for reference only. Phase 1A–6 ship the light theme alone; there is no theme toggle and no `prefers-color-scheme` switch.


| Token | Hex |
|---|---|
| `primary` / `onPrimary` | #AFC6FF / #0E2448 |
| `secondary` (links) | #B8C4FF |
| `tertiary` / `onTertiary` | #E9C35C / #2B2000 |
| `surface` / `surfaceContainer` | #111318 / #1D2027 |
| `onSurface` / `onSurfaceVariant` | #E6E7EA / #B6BAC4 |
| `outline` | #8C909A |
| `error` / `success` / `warning` | #FFB4AB / #7FD99B / #FFB95C |

| Pair | Ratio |
|---|---|
| onSurface on surface | 15.03 |
| onSurface on surfaceContainer | 13.18 |
| onSurfaceVariant on surface | 9.56 |
| onSurfaceVariant on surfaceContainer | 8.39 |
| primary on surface | 10.92 |
| onPrimary on primary | 9.05 |
| secondary (link) on surfaceContainer | 9.61 |
| tertiary on surface | 10.99 |
| onTertiary on tertiary | 9.49 |
| error / success / warning on surface | 10.94 / 10.88 / 10.92 |
| outline on surface (UI) | 5.81 |

Colour is never the only signal: credits show "+" and a "Credit" label (or icon with an accessible name), debits "−"; statuses use a chip with text.

## 3. Type scale

**Phase 7A (2026-12-21):** the public pages have their own display scale with `clamp()` sizes (§13.4); this scale is unchanged for the app.

Font: **Geist Sans** (400, 500, 600), fallback `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Money uses `font-variant-numeric: tabular-nums` (Geist has tabular figures). Sizes in px / line height.

| MD3 role (token) | Size / line | Weight | MUI variant |
|---|---|---|---|
| `displayLarge` | 57/64 | 400 | — (marketing only, custom) |
| `displayMedium` | 45/52 | 500 | `h1` on landing hero (clamp to 36/44 on phones) |
| `displaySmall` | 36/44 | 500 | landing section titles |
| `headlineLarge` | 32/40 | 600 | `h1` in app pages (28/36 on phones) |
| `headlineMedium` | 28/36 | 600 | `h2` |
| `headlineSmall` | 24/32 | 600 | `h3`, balance amounts on cards |
| `titleLarge` | 22/28 | 600 | `h4`, app bar title |
| `titleMedium` | 16/24 | 600 | `h5`, card titles |
| `titleSmall` | 14/20 | 600 | `h6`, `subtitle2` |
| `bodyLarge` | 16/24 | 400 | `body1` (default), all inputs (16 px stops iOS zoom) |
| `bodyMedium` | 14/20 | 400 | `body2` |
| `bodySmall` | 12/16 | 400 | `caption` |
| `labelLarge` | 14/20 | 600 | `button` (no uppercase) |
| `labelMedium` | 12/16 | 600 | chips, nav labels |
| `labelSmall` | 11/16 | 600 | badges (never for essential info) |

Text scales with the browser setting (rem units); layouts tested at 200% zoom.

## 4. Spacing (8 px grid)

`theme.spacing(n) = 8n px`. Tokens: `space.half` 4 (icon gaps only), `space.1` 8, `space.2` 16, `space.3` 24, `space.4` 32, `space.5` 40, `space.6` 48, `space.8` 64. Page padding: 16 phone, 24 tablet, 32 desktop. Card padding 16 / 24. Section gap 24 / 32. Content max width 1200 (app), 1280 (landing).

## 5. Shape (radius)

**Phase 7A (2026-12-21):** on public and auth pages only, buttons are pills (`shape.full`), cards 20 px and auth inputs 12 px (§13.5).

Reference uses 8 px (`--radius: 0.5rem`). Tokens: `shape.xs` 4 (badges), `shape.sm` 8 (buttons, inputs, chips, menus; reference look), `shape.md` 12 (cards, snackbars), `shape.lg` 16 (FAB, bottom sheets, nav indicator), `shape.xl` 28 (dialogs), `shape.full` 9999 (avatars, pills, nav-rail active indicator).

## 6. Elevation

**Phase 7A (2026-12-21):** public pages use no shadows at all; depth comes from the band switches and `surfaceElevatedDark` (§13.1).

MD3 levels, tonal surfaces first, shadows light. Tokens `elevation.0`–`elevation.5` = 0, 1, 3, 6, 8, 12 dp.
- Level 0 + `outlineVariant` border: cards, tables (reference cards are flat with a border).
- Level 1: app bar when scrolled.
- Level 2: menus, popovers, select lists.
- Level 3: FAB, snackbars, dialogs.
- Dark mode uses lighter surface tones instead of heavier shadows.

## 7. Breakpoints and navigation

**Phase 7A (2026-12-21):** the public header is now dark with four page links and the drawer under `md` (§13.6); member and staff navigation unchanged.

MUI breakpoints customised to MD3 window classes: `xs` 0, `sm` 600, `md` 840, `lg` 1200, `xl` 1600.

| Window | Width | Member/staff navigation | Main action |
|---|---|---|---|
| Compact (phone) | < 600 | `BottomNavigation` (80 px), 4 destinations + "More": **Home, Accounts, Move money, Cards, More**; top `AppBar` with title, notifications, account menu | Extended `Fab` "Move money" beside or below the page heading |
| Medium (tablet) | 600–1199 | **Navigation rail** (80 px) on the left with icons + labels | same |
| Expanded (desktop) | ≥ 1200 | Permanent **sidebar** `Drawer` 280 px: logo, member block (name, masked email), nav list, sign-out at the bottom (reference layout) | same |

**Built so far (Phase 5A):** Home, Accounts, Move money, Cards and Security. Cards is the fifth item (Phase 5A): with it the phone bar has 5 destinations, so no overflow is needed, and it is also reached from the checking account page. The pages for transfers, linked accounts, payees and schedules belong to Move money and keep it marked as current; /notifications marks no item. **Phase 5B:** "Deposit a check" is a choice in the Move money menu (/move-money) and a button on the checking and savings pages, **not a sixth phone navigation item** (5 destinations stay; a sixth would make each target narrower than the labels need at 320 px). Its pages (/move-money/deposit-check, /move-money/check-deposits) keep Move money marked. Certificates belong to Accounts: /accounts/certificates/new, /accounts/certificates/terms and a certificate's own /accounts/[id] keep Accounts marked. **Phase 6B (D76):** disputes belong to Accounts too, **not a sixth phone navigation item**: "Dispute this transaction" and "Disputed" on a history row, and "Your disputes" on /accounts (the Accounts page is the member's list of what they hold; there is no profile menu). /accounts/[id]/dispute, /disputes and /disputes/[id] keep Accounts marked.

**Bell (Phase 5A, D55):** a `Badge` showing the unread count and a name with the count in words ("3 unread notifications", "1 unread notification", "No unread notifications"). On phones and tablets an `IconButton` in the top bar, beside Sign out, with that name; on desktop, which has no top bar, a button at the top of the sidebar under the member block that **shows those same words**, so its name is exactly what it shows (WCAG 2.5.3; found on the production build, 2026-12-19: "Notifications" shown with the name "Notifications, 4 unread" failed axe's label-content-name-mismatch) (owner, 2026-12-19). It links to /notifications. The badge shows the whole count, never "99+", and there is no badge at 0: axe reads a badge's text even under `aria-hidden`, and MUI keeps the last count in a fading badge, so a hidden "2" beside "No unread notifications" failed the same rule (5A walkthrough, 2026-12-19).

**Floating button (D44):** an extended `Fab` in the heading row of Home, /accounts and /accounts/[id], never in the transfer flow, on statements or on Security. It is part of the page, not fixed to the window, so it never covers the footer line, the bottom navigation, an amount or a button.

**Layout:** One component (`MemberNav`, marked `data-member-nav`) is laid out three ways by width; the page keeps room for it through `--bottom-nav-height` and `--side-nav-width` in the theme. Phones and tablets also have a top bar with the logo and "Sign out"; on desktop both are in the sidebar.

Public pages: sticky top `AppBar`; under `md` the links move into a `Drawer`. Auth pages: see §8.

Staff console uses the same shell with staff destinations and a "STAFF" chip in the app bar; it has no FAB. **Phase 7A (owner, 2026-12-21):** the chip shows the role beside the marking once `/staff/me` has answered: "STAFF · Teller", "STAFF · Support", "STAFF · Manager". Only destinations that exist are shown (never a button, menu or link for something not built): after Phase 5B, Home and **"Check deposits"** with the number waiting in words and a badge ("Check deposits, 3 waiting"), for staff with `CheckDepositsReview` only. Phase 6B adds Reversals, Disputes and the Audit log.

**Staff navigation by role (Phase 6A; Phase 6B adds Reversals, Disputes and Audit log):** the items a role holds, in this order, and nothing else; the staff home lists the same tools as cards with one sentence each.

| Role | Navigation | Home |
|---|---|---|
| support | Home, **Members**, Audit log (own actions) | Members, Audit log |
| teller | Home, **Members**, Check deposits, Reversals (own requests) | Members, Check deposits, Reversals |
| compliance_admin | Home, **Members**, Check deposits, Reversals (the approval queue), Disputes, Audit log | Members, Check deposits, Reversals, Disputes, Audit log |

Members is shown to every role with `MembersRead`; Check deposits to those with `CheckDepositsReview`; Reversals to those with `ReversalsRequest`; Disputes to those with `DisputesResolve`; Audit log to those with `AuditReadOwn` or `AuditReadAll` (Phase 6B). Built in Phase 6B (2026-12-20) as in the table. /staff/reversals, /staff/disputes and /staff/audit and everything under them keep their item marked; the reversal form under a member keeps Members marked. `/staff/me` answers which tools the role holds (`tools`), so neither the bar nor the home page asks for anything the role can't open. /staff/members and everything under it keep Members marked.

**Role names (owner, 2026-12-20; Phase 7A):** compliance_admin is shown as "Manager" wherever a role is put into words (the chip, the staff home, the audit viewer, the reversal and dispute texts). The tables above keep the stored value, `compliance_admin`.

## 8. Split-screen auth layout ("Clean Fintech Minimalism")

**Phase 7A (owner, 2026-12-21):** kept and restyled: the brand panel is `canvasDark` (black) with the white logo, its gold coin as the stamp, the form panel white; the 600–1199 strip is dark too; labels sit above the fields; inputs have 12 px corners; buttons are pills. Same fields, names, order, messages and routes. The three points are the ones below ("Two-factor sign-in" replaces the resource's earlier "Database-backed sessions with rotating tokens", which this section never had).

**Wording (owner, 2026-12-21, 01:21; §13.9):** nothing on these pages calls the product, its money or its data simulated, made up or a student project. The brand panel's promise is "Banking that counts every cent."; its three points are "Checking, savings and share certificates", "Two-factor sign-in" and "An alert for every new device"; its small line "Every balance is worked out from the ledger, entry by entry." The table below keeps its 2026-12-15 wording for the record.

| Window | Layout |
|---|---|
| ≥ 1200 | Two columns 5:7. Left **brand panel**: navy→blue gradient (#1B3A6B → #3A55C4), Tavren Holt logo, one-line promise, three plain points ("Simulated money, real banking flows", "Two-factor sign-in", "Built as a student project"), small pattern. Right: form centred, max width 440, on `surface`. |
| 600–1199 | Compact brand strip on top (logo + one line, 120 px), form card below, max width 480. |
| < 600 | Form only, with logo above the title; full-width fields; no card border. |

Same fields everywhere: labels above (not placeholders), 56 px outlined `TextField`s, helper text under each field, show/hide password, full-width primary button, secondary link actions with ≥ 48 px targets. The sign-up page starts with "Use made-up details only." (2026-12-21: now "Tell us about yourself, with an email address where you can receive your code. You'll get a Member number; we never ask for a Social Security number."; the required checkbox reads "I confirm the details I've entered are correct.", §13.9.) MFA screen: 6 single-digit inputs that accept paste, plus "Use a recovery code".

No trust claims like "Bank-Level Security" (reference login); nothing that implies a real bank.

## 9. Footer line (replaced the banner, owner 2026-12-15)

- Text on every page: "**Tavren Holt**" Nothing else, no link, no close button. The same sentence is in the meta description, in README.md and on printed statements.
- **The only text that says so (owner, 2026-12-21, 01:21; §13.9):** apart from this line (on every page, in every email, on printed statements and on the drawn check, and at the start of every page description), nothing users see calls the product, its money or its data a test, a sample, simulated, fake, made up, mock, dummy, fictional, fictitious, invented, practice or pretend, or says it isn't real.
- Rendered by the **root layout** (`SiteNotice`), last in `<body>` and outside every route group: public, auth, member, staff, error and not-found pages all have it. It also ends every email. `global-error.tsx` replaces the root layout, so it renders the line itself.
- Small and quiet: `caption` (12 px) text in `onSurfaceVariant` on `surfaceContainer` (6.44:1), about 28 px high, centred, with a thin `outlineVariant` line above it.
- `position: sticky; bottom: 0`, so it is in view at every scroll position and never lies over the end of the page. On phones with the bottom navigation it sits directly above it (`bottom: var(--bottom-nav-height)`). `z-index: 1600`, above MUI's app bar 1100, drawer 1200, modal 1300, snackbar 1400 and tooltip 1500, so nothing covers it. Drawers leave room for it at the bottom; keyboard focus scrolls clear of it (`scroll-padding-bottom`, in rem since Phase 7D so it grows with the text: at 200% text the line is taller and may wrap). At the top, focus stops below the app bar (`scroll-padding-top`, 72 px); on staff pages the bar measures itself, because on a phone it is several rows high (169 to 225 px) and "Skip to main content" and Shift+Tab stopped under it (found by the OPS-005 look, fixed 2026-12-21; nothing moves at rest). While a snackbar shows, focus stops above it as well (`scroll-padding-bottom` 140 px): the first 7A final set found "Release" and "Place a hold" under "Hold placed" on a phone.
- In print it is the last line of the document. On a statement it is at the foot of **every** printed page: the transaction table ends each page with an empty row of that height, so nothing prints under it. Navigation, links and buttons carry `data-screen-only` and are left out.
- **The public footer** (logo, "Sign in", "Open an account", "Built with…") is only on the landing pages, which render it in their layout. The member and staff sign-in, sign-up and code pages show only the footer line, like signed-in pages (owner, 2026-12-25; until then they had the public footer too). Signed-in member pages, the staff console, and the not-found and error pages show only the footer line (owner, Phase 5A review, 2026-12-19). The root layout lets the page fill the window, so the line sits at the bottom of a short page either way.
- No full-screen dialogs: phone flows that need a full screen are routes.
- The word "demo" appears in no visible text, title, label, message or file name. The walkthrough checks that, and the line, on every page.

## 10. Money formatting and clipping

- Source of truth: integer cents. One formatter, `formatCents(cents, { sign })` in `src/utils/money.ts`: splits with integer math (no `/ 100` float), groups the dollars with `Intl.NumberFormat("en-US")`, returns "$1,234.56". Negative uses the real minus sign: "−$12.34".
- Signed lists: "+$40.00" (credit, `success` colour + "Credit" text for screen readers), "−$40.00" (debit, `onSurface`). Pending items in `warning` with a "Pending" chip.
- Input: a text field with `inputMode="decimal"`, "$" adornment, parsing by string (`parseDollarsToCents("1,234.5") → 123450`), rejects more than 2 decimals; the API gets cents.
- Two balances on account screens: **Available** (large) and **Ledger** ("Current balance"), with a hold note when they differ.
- Never clipped: amounts use `white-space: nowrap`, `tabular-nums`, no `text-overflow: ellipsis`; the label wraps or moves above the amount instead. Large balances step down one type size with `clamp()`; tables put amounts in right-aligned columns with `min-width: max-content`. Tested with $99,999,999.99 at 320 px wide; the walkthrough asserts `scrollWidth ≤ clientWidth` on every amount element (`data-amount`).
- Interest wording: rates are always labeled **"Interest rate"** (e.g. "Interest rate 2.00%"), never "APR". Savings and certificates (3.50%, APY 3.56%, Phase 5B) also show **"Annual percentage yield (APY)"** (2.02%) (owner, 2026-12-19; until then the rule also said never "APY").
- **Times** are New York time with "ET", never the browser's own zone. A past event (a notification, a Security alert, a session's last use) shows the minute it happened in (`formatEventTime`: "Dec 19, 2026, 12:40 AM ET"); a time that promises something (a limit's end, a cut-off) rounds up to the next whole minute (`formatMoment`) (owner, Phase 5A review, 2026-12-19).
- Masking: account "••••1234", card "•••• 4821". Balance hide toggle (reference) kept; hidden state shows "••••••" with an accessible label "Balance hidden".

## 11. Components and states

- **Buttons:** `contained` (primary action, one per view), `outlined`, `text`; min height **48 px** (MUI default 36.5 is overridden), labels sentence case, no uppercase. Destructive actions use `error` and a confirm dialog.
- **Icon buttons, checkboxes, radios, switches:** 48 × 48 hit area.
- **Lists/nav items:** min height 48 (56 with two lines).
- **Text fields:** outlined, 56 px, label always visible, error text under the field plus `aria-describedby`.
- **Snackbars:** bottom centre on phones (above the bottom nav), bottom left on desktop; 4–6 s; never the only place an error appears for a form.
- **Skeletons:** shaped like the content, shown only during loading; `aria-busy` on the region.
- **Dialogs:** confirmations and short forms; focus trapped; `shape.xl`. The harmless answer has the focus first; closing gives it back to the button, and a confirmed answer moves it to the result.
- **Chips:** status (Pending, Posted, Returned, Frozen, On hold) with text, not colour only.
- **Empty states:** icon, one sentence, one action.
- **Focus:** visible 3 px `secondary` outline with 2 px offset on every interactive element. Tabs draw it inside (−3 px offset), like checkboxes and radios, because the tab row clips anything outside it (Phase 7D: the Reversals and Cash tabs had no visible ring by keyboard).
- **Motion:** 150–250 ms, standard easing; respects `prefers-reduced-motion`; no hover scaling (reference scales every link/button on hover; dropped).

### Move money (Phase 3)
- One address, `/move-money`: choose "Between my accounts" or "To another member", then **details → review → done**. Each step has its own history entry, so the browser's Back works; what was typed stays in memory only (never in the address or in browser storage). Opened directly or reloaded on review or done, it starts again at the details, empty.
- Each step moves focus to its heading. One main button per step, 48 px, disabled while sending.
- Review lists From, To, Amount, Note, Date and, when it applies, "From savings (overdraft protection)" as a description list. Done shows the reference, and links to the account and to a new transfer.
- Errors sit under the field they are about; a limit message names the limit and what is left today. A lost answer is a warning, not an error: "We don't know yet whether this went through", with "Try again".
- Overdraft protection: a labelled `Switch` with a plain explanation on the checking account page.
- Transaction types: "Transfer", "Transfer to a member", "Transfer from a member", "Overdraft protection", "Transfer to another bank", "Transfer from another bank", "Returned transfer".

### Other banks (Phase 4A)
- Third choice on /move-money: "To or from another bank", with the same steps and rules. The first field is the direction (two radio buttons, "Send to another bank" and "Bring from another bank"). Without a linked account it offers to link one and comes back.
- Review and done say in words when the money leaves or arrives, from dates the server worked out: "Submitted after 4:00 PM ET, so it starts on Thursday, December 17."
- `/move-money/linked-accounts`: the list, "Link an account" (bank, then account, then an optional nickname), nickname, and remove with a confirm `Dialog`.
- `/move-money/transfers`: every transfer, newest first, as a list on all sizes; filters for kind and state; a `Chip` with words for the state: Pending and Processing in `warning`, Posted in `success`, Returned and Failed in `error`, Cancelled in `onSurfaceVariant`, always on a light surface with an outline. `/move-money/transfers/[reference]`: the steps so far with dates, what happens next, the reason of a return, and Cancel with a confirm dialog while that is possible.
- Account pages: pending transfers above the history, with the amount on hold, so the gap between Current and Available is explained.

### Bill pay and schedules (Phase 4B)
- Fourth choice on /move-money: "Pay a bill", from checking only, with the same steps and rules (details → review → done; Back, reload, errors, double presses, lost answers and keys as in Phase 3). Without a payee it offers to add one and comes back to the payment.
- **When**, on every choice: three radio buttons, "Now", "On a date" and "Repeating". On a date: a date field (tomorrow up to 365 days ahead). Repeating: how often (weekly, every 2 weeks, monthly), for monthly the day (1 to 28, or "Last day of the month"), the first date, and the end (never, after a number of payments, on a date). Errors sit under their field.
- Review and done say in plain words when the money moves, from dates the server worked out: "Every month on the last day, starting Thursday, December 31. The next one: Thursday, December 31." For another bank or a payee also when it leaves and arrives: "Delivered by Friday, January 8." and, when a date isn't a business day, "Saturdays, Sundays and holidays aren't business days: it is sent on the next one."
- `/move-money/payees`: the list (biller, category, masked account, nickname), "Add a payee" (category, then biller, then one of its sample accounts, then an optional nickname), nickname, and remove with a confirm `Dialog`. A refused removal says which payment or schedule uses it.
- `/move-money/schedules`: two sections, Active and Finished (finished and cancelled), each a list with the next date, amount, what and to whom, and a `Chip` with words (Active, Finished, Cancelled). `/move-money/schedules/[id]`: the dates so far with their result (Made, with a link to its transfer; Skipped, with the reason), what happens next, and "Change", "Skip next" and "Cancel schedule", each with a confirm `Dialog`. Change is a short form (amount, next date, end) on its own route, `/move-money/schedules/[id]/change`.
- `/move-money/transfers` also lists bill payments, with "Bill payments" in the kind filter; a transfer made by a schedule says "Made by a schedule" with a link to it. Details of a bill payment show the payee and the "Delivered by" date.
- Transaction types: "Bill payment" and "Returned bill payment"; account pages, statements, search and CSV show the payee's nickname, or the biller's name.
- States in words on a light surface with an outline: schedule dates "Made" (`success`), "Skipped" (`warning`, with the reason), "Next" (`onSurfaceVariant`).

### Notifications, cards, interest and the fee (Phase 5A)
- `/notifications`: a list, newest first, 20 at a time with "Show more"; each row is a link to `/notifications/[id]` with the short title, the time, and "Unread" or "Read" in words (a `Chip`, plus bold title when unread). "Mark all as read" above the list. Empty: icon, "No notifications yet.". Error: `LoadError` with "Try again".
- `/notifications/[id]`: the title, the time, the text, and one link to what it is about ("View the transfer", "View the schedule", "View your card", "View the account", "View the statement", "Go to Security"). Opening it marks it read. Another member's or an unknown id: the not-found message.
- `/cards`: the current card first: the **card face** (our own design: navy gradient, the Tavren Holt logo (white, §15), "Debit", "•••• 4821", "Expires 12/30", the name, at most 26 characters, shortened by whole words: the full name, else the first initial and the last name, else the last name, else as many of its words as fit; no card network name or logo, no number beyond the last 4, no CVV), the status as a `Chip` with words and an icon (Active in `success`, Frozen in `secondary` with a snowflake icon, Lost in `onSurfaceVariant`; never MUI's `info`, which the theme doesn't define and which fails contrast on white), then the actions: "Freeze card" / "Unfreeze card" (one press, the result in words and icon), "Set a PIN" / "Change PIN" (a route, `/cards/[id]/pin`: password, the 6-digit code when two-step sign-in is on, new PIN, new PIN again; errors under their field), and "Report lost" (outlined, `error`, with a confirm `Dialog` saying it can't be undone and that a new card comes at once). Lost cards are listed below, each with its last 4, "Lost" and the day. The checking account page shows a short card summary (last 4, expiry, status) with a link to /cards.
- Savings account page: "Interest rate 2.00%", "Annual percentage yield (APY) 2.02%", "Interest earned this month, not yet paid" and "Interest paid this year" as a description list under the balances.
- Transaction types: "Interest" and "Monthly service fee". Statements: savings says "Interest earned in November: $18.63, paid on December 1" (or "less than one cent so far, paid with a later month"); checking says the fee decision with the average daily balance ("Monthly service fee: $5.00, charged on December 1. Average daily balance $400.00." / "No monthly service fee: the average daily balance was $500.00 or more." / "No monthly service fee for the month the account opened." / "No monthly service fee: less than $5.00 was available on December 1.").

### Certificates and check deposits (Phase 5B)
- **Open a certificate** (`/accounts/certificates/new`, from "Open a certificate" on /accounts and Home): details (amount, from checking or savings with the available balance shown, at maturity: "Renew for another 12 months" or "Move the money to" checking or savings) → review → done, with the Phase 3 rules (Back, reload, errors under their field, double presses, lost answers and keys). The review shows the disclosures as a description list and plain sentences: "Interest rate 3.50%", "Annual percentage yield (APY) 3.56%", "Term 12 months", "Matures on Monday, January 31, 2028", "Early withdrawal penalty: 90 days of interest on the amount at the start of the term ($86.30 for this amount)", what happens at maturity, the 10-day grace period after a renewal, and "No money can be added or taken out during the term, except by closing the whole certificate." A required checkbox "I've read the certificate terms" with a link to `/accounts/certificates/terms` (printable, the same text, with `data-screen-only` on the links and buttons).
- **Accounts list and Home:** certificates in their own group under checking and savings, each with balance and "Matures Jan 31, 2028" (or a "Closed" chip with its day). No floating button for them; "Open a certificate" is an outlined button.
- **Certificate page** (`/accounts/[id]` for a certificate): Balance, then a description list: Starting balance, Interest rate, APY, Opened, Matures (with "123 days left"), "Interest earned this month, not yet paid", "Interest paid so far", "At maturity" (the choice) with "Change" (a short form on its own route, `/accounts/[id]/maturity`, until the day before maturity) and "Close early" (outlined, `error`, with a confirm `Dialog` listing exactly "Interest to date $8.70", "Early withdrawal penalty $86.30" (or "No penalty: grace period until …"), "Arrives in savings ••••5678 $9,997.37", and the destination choice). No transfer button. History, search, CSV and statements as for other accounts. Closed: a "Closed" chip, $0.00, history and statements stay.
- **(The images of the next three lines went in Phase 7B, §14.3.)** **Deposit a check** (`/move-money/deposit-check`): a plain line first: "Deposit the check you get below." "Get a check to deposit": amount field and two download links (front, back). Then the steps: account (checking or savings) and amount → front → back (each: "Take a photo" on phones, `<input type="file" accept="image/jpeg,image/png" capture="environment">`, "Choose a file" elsewhere; a preview of the chosen image with its accessible name; errors in words under the field: "This file isn't a JPEG or PNG image.", "This image is over 2 MB.", "This image is over 4000 pixels on a side.") → review → done ("Submitted. We'll tell you when it's reviewed. Your available balance doesn't change until then."). Limits named in words with what is left today.
- **Check deposits** (`/move-money/check-deposits`): a list, newest first, with amount, account, submitted time and a `Chip` with words: Submitted and In review in `warning`, Approved in `success`, Rejected in `error`. `/move-money/check-deposits/[id]`: the steps with their times (submitted, in review, approved or rejected, available on …), the reason in plain words if rejected, the images while they are kept, then "The images were deleted 30 days after the decision. The details stay."
- **Staff: Check deposits** (`/staff/check-deposits`): the queue, oldest first, 20 a page with "Show more", rows with amount, account type, masked name and Member number, submitted time (ET), "In review by Sam T. since 2:04 PM ET" when claimed, and a "Possible duplicate" chip in `warning` with words. `/staff/check-deposits/[id]`: claims on opening; both images side by side on desktop, stacked on phones, each with "Zoom in" and "Zoom out" buttons (keyboard and pointer) inside a scrollable, focusable region; the member's amount, account, the member's last 5 deposits with their results, the duplicate warning with a link to the other deposit. Actions: "Amount on the check" field and "Approve"; "Reject" with a reason `Select` and an optional "Note for staff" field. Someone else's claim: read only, "In review by … since …". Decided: the result, by whom and when.
- Transaction types: "Certificate opened", "Interest", "Early withdrawal penalty", "Certificate paid out", "Mobile check deposit".

### Staff console: members, holds and locks (Phase 6A)
- **Members** (`/staff/members`): one search field, labelled "Member number, email or last name", with helper text "A last name needs at least 3 letters; you can add a first name: Rivera Al." (example name changed 2026-12-21, §13.9) and a Search button; the query lives in the address (`?q=`), so Back and reload keep it. A refusal shows under the field in words. Results: a list (all sizes), 20 at a time with "Show more", each row a 48 px link with the full name, then "Member number K7QF-2MXP", the masked email, "Member since Dec 15, 2026" and a status `Chip` with words (Active in `success`, Locked in `error` with a lock icon, Waiting for email verification and Closed in `onSurfaceVariant`). Empty: "No members match." with the search kept. Before any search: one sentence on what can be searched.
- **Member page** (`/staff/members/[publicId]`): a back link to the search, the name as `h1`, the status chip and, for staff holding them, the actions in one row that wraps: "Lock sign-in" (outlined, `error`) or "Unlock sign-in", and "Sign out of all devices" (outlined). Then sections in one column on phones and two on desktop (profile and actions left, money right), each a `Card` with an `h2`: **Profile** (description list: Member number, email, phone, joined, status, two-step sign-in On/Off, active sessions, and while locked "Locked on … · reason in words · by Sam T." with the staff note); **Accounts** (one card per account, open and closed, masked number and type, "Available" large and "Current balance" smaller, "On hold" when holds exist, a "Place a hold" button on open checking and savings for staff with `HoldsManage`, and "History and statements"); **Holds** (every active hold: amount, kind in words ("Staff hold", "Check deposit", "Transfer to another bank", "Transfer from another bank", "Bill payment"), release date or "Until it's released", for staff holds the reason in words, the note and "Placed by Sam T. on …"; "Release" only on staff and check-deposit holds for staff with `HoldsManage`, and the words "Ends with its transfer" on the others); **Cards** (last 4, expiry, status chip; nothing else); **Check deposits** (amount, account, submitted, status chip, the reason if rejected); **Scheduled transfers** and **Payees** (as the member's lists, without any control). Nothing on the page is a text field except in the action dialogs and the place-hold page.
- **Account** (`/staff/members/[publicId]/accounts/[accountId]`): the balances, the holds, the member's own history component (search, filters in the address, running balance, paging) and the statement months, each linking to the printable statement (`…/statements/[YYYY-MM]`, the member's statement layout with the footer line on every printed page).
- **Place a hold** (`/staff/members/[publicId]/holds/new?account=`): a short form on its own route: account (radio buttons of the open checking and savings, each with its available balance), amount (with "Up to $700.00 available"), reason (`Select`: Suspected fraud, Legal order, Account review, Deposit review, Other), "Note for staff" (required for Other, never shown to the member), "Until" (optional date, tomorrow to 90 days ahead; empty = until released). "Review" opens a confirm `Dialog` that says exactly what will happen: "Place a hold of $300.00 on checking ••••1234 until it's released. Available goes from $1,000.00 to $700.00. The member is told: 'We're reviewing your account.' They won't see your note." with "Place hold" and "Cancel" (the harmless answer focused first). Done: back to the member page with a snackbar and the hold in the list; the same key is kept for a retry after a lost answer, and a double press places one.
- **Release, lock, unlock, sign out of all devices:** each a confirm `Dialog` with its short form (a reason `Select` and an optional note; the lock's note is required for Other) and one sentence of exactly what happens: "Release the hold of $300.00 on checking ••••1234. The money is available at once and the member is told." / "Release the check deposit hold of $925.00 early. The money is available at once; the check is still collected on Thursday, March 11." / "Lock online banking for Avery Sample. Every session ends now and they can't sign in until it's unlocked. They get an email saying access is locked, without the reason." / "Unlock online banking for Avery Sample. They can sign in again; nothing else changes." / "Sign Avery Sample out of all devices. They can sign in again at once." / delete, for Managers (owner, 2026-12-26; a reason, no note): "Delete Avery Sample. Their membership, accounts, any money in them and every record of them are deleted now. This can't be undone. Their email can be used to sign up again." A plain "Nothing changed" answer (already locked) shows as an `info` alert, not an error.
- **Member's view of a staff hold:** on the account page, a "Holds" list under the balances: "$300.00 · Held by Tavren Holt", the reason in plain words ("We're reviewing your account.", "Suspected fraud on the account.", "A legal order.", "We're reviewing a deposit.", "Held by Tavren Holt." for Other), and "Until Wednesday, March 10, 2027" or "Until it's released"; the gap between Available and Current balance is then explained. Never the note or who placed it. Notifications: "Money on hold", "Hold released", "Funds available early", "Online banking access locked", "Online banking access unlocked", "Signed out of all devices by Tavren Holt".
- Loading skeletons, the not-found message for an unknown member or account, `StaffLoadError` for failures (a 403 offers the way back to the console home), and nothing of the member or the staff member stays after sign-out (a full page load to sign-in). Amounts never clip at 320 px; masked numbers only; statuses in words as well as colour. Statements of a certificate say its interest like savings, and the penalty and payout lines; the sample check and every email end with nothing that says "demo".

### Staff console: reversals, disputes and the audit log (Phase 6B)
- **History rows** (member and staff): a reversed transaction says "Reversed" in words (a `Chip` in `onSurfaceVariant` with an outline) with a link "See the reversal" to the reversal's row; a reversal's row says "Reversal of J…" with a link back. A disputed debit says "Disputed" (`warning` chip) with a link to the dispute (member: /disputes/[id]; staff: /staff/disputes/[id] for those with `DisputesResolve`). A debit that can be disputed has a text button "Dispute this transaction" (member only). The running balance column is unchanged: reversals and dispute journals are rows of their own.
- **Reverse transaction** (staff with `ReversalsRequest`): a text button on each reversible journal row of the staff account history; journals that can't be reversed show no button. `/staff/members/[publicId]/reversals/new?reference=`: the journal as a description list (Reference, Date, Type, Total), every entry in a list (masked account and short name, "Debit" or "Credit" in words, amount), "Needs a second approver" (`warning`) at $1,000.00 and above, a reason `Select` (Posted in error, Duplicate, Member request, Suspected fraud, Other), "Note for staff" (`NoteField`, required for Other). "Review" opens a confirm `Dialog` with one line per account: "Checking ••••5678 · Riley E.: −$300.00, available $800.00 → $500.00" and the sentence "This posts now and both members are told." or "This waits for a second approver. Nothing moves until then." A refusal (not enough available, already reversed, pending, disputed, not reversible) says why in words under the heading, with the amount available when it applies.
- **Reversals** (`/staff/reversals`): a teller sees "Your requests"; a compliance_admin two tabs, "Waiting for approval" (with the count, oldest first) and "All requests" (newest first). **Phase 7D (task 1a):** the two tabs no longer scroll: on a phone they share the row and their words wrap, as on the Cash page (§16), because at 320 px "All requests" was pushed out of view and at 200% text both were cut off (found by the phase-7d walkthrough). Rows: total, type in words, the journal's reference, requested by and when, a status `Chip` (Waiting in `warning`, Posted in `success`, Rejected in `error`, Cancelled in `onSurfaceVariant`). `/staff/reversals/[id]`: the request (journal, entries, reason in words, the note, who and when), the steps, and for a compliance_admin who isn't the requester "Approve" (with an optional approval note, `NoteField`) and "Reject" (reason `Select`: Not justified, Wrong transaction, Member contacted, Other; note `NoteField`, required for Other), each with a confirm `Dialog` saying exactly what happens; for the requester "Cancel request" and the words "You requested this, so another Manager must approve it."; nothing else.
- **Disputes** (`/staff/disputes`, compliance_admin): the open ones, "3 open" in words, oldest first, 20 at a time with "Show more": amount, type, the member's short name and masked Member number, submitted, a status `Chip` (Submitted in `warning`, Provisional credit in `secondary`). `/staff/disputes/[id]`: the transaction with its entries, the member with a link to the member view, the member's reason in words and description, the history, then the actions that fit its state: "Post provisional credit", "Resolve for the member", "Resolve for the credit union"; each a confirm `Dialog` with a reason `Select`, a note (`NoteField`) and one sentence: "Credit $60.00 to checking ••••1234 now, while you look into it." / "The $60.00 provisional credit becomes final. The member's balance doesn't change." / "Credit $60.00 to checking ••••1234. This is final." / "Take back the $60.00 provisional credit from checking ••••1234: $35.00 is available now; $25.00 will be written off." / "Close the dispute. No money moves." Resolved: the outcome, by whom and when, and "Shortfall written off $25.00" when there was one.
- **Audit log** (`/staff/audit`): filters in one row that wraps (From, To as date fields; Action `Select`, its choices and their words from `/staff/audit/actors`; Outcome `Select`; Staff member `Select`, fixed to themselves and disabled for support; Member number `TextField`), "Apply" and "Clear", all in the address (`?from=&to=&action=&outcome=&actor=&member=`), so Back and reload keep them. A list (all sizes), 50 at a time with "Show more": time (ET), actor ("Sam T. · Teller", "Member", "Job · hold-release"), the action in words, an outcome `Chip` (Success in `success`, Refused in `error`), the target's masked label, and "Hash checked" or "Hash doesn't match" in words with an icon. Each row opens a detail (an expandable region, keyboard too): IP address, user agent, request id, session (first 8 characters), reason in words and the summary of changes as a description list.
- **Member: Dispute this transaction** (`/accounts/[id]/dispute?reference=`): the transaction (date, description, amount) as a description list, then reason (radio buttons: "I didn't make or allow it", "The amount is wrong", "I was charged twice", "It never arrived", "Something else"), amount (the whole amount filled in, "Up to $60.00"), "Tell us what happened" (`NoteField`, required, 500 characters) → review → done ("We received your dispute DSP…. We'll tell you what we decide."), with the Phase 3 rules (Back, reload, errors under their field, double presses, lost answers and keys). Can't be disputed: one sentence why ("This payment can still come back from the biller, so it can't be disputed yet." / "More than 60 days have passed since this transaction." / "You already disputed this transaction.").
- **Member: Your disputes** (`/disputes`): a list, newest first, each with amount, what it was ("To Velmorra Electric"), submitted and a status `Chip` in words ("Submitted", "Provisional credit", "Resolved in your favor", "Closed", "Withdrawn"). `/disputes/[id]`: the steps with their times and the outcome in plain words ("Resolved in your favor: the $60.00 credit is final." / "Closed: we found the payment correct. We took back $35.00 of the provisional credit."), and "Withdraw dispute" (outlined, with a confirm `Dialog`) while it is submitted. Never a staff note. Notifications: "Transaction reversed", "Dispute received", "Provisional credit for your dispute", "Dispute resolved in your favor", "Dispute closed".
- Every new page has loading skeletons, empty states, the not-found message for an unknown or another member's id, `StaffLoadError` (a 403 offers the way back to the console home), amounts that never clip at 320 px, masked numbers, statuses in words as well as colour, and nothing of the member or staff member after sign-out (a full page load to sign-in).

## 12. Conflicts between the reference and our rules

**Phase 7A (2026-12-21):** R13 onwards, for the second reference, are in §13.2.

Listed for the owner. In each case the rule wins and the reference is adapted, unless you say otherwise.

| # | Reference does | Rule | What we do |
|---|---|---|---|
| R1 | Brand "American Horizon", its logo (`americanh-logo.*`, `skyflex-logo.tsx`), people photos | Replace any name/logo/branding | **Changed 2026-12-21 (owner, Phase 7C):** the Tavren Holt logo, §15 (a solid T with a curved inner corner and a gold coin, then the word); the earlier shield-shaped crest is gone; no reference images reused |
| R2 | Products page says "FDIC insured" | No regulator claims | Removed |
| R3 | White text on the blue→gold gradient (2.25:1 on gold) | WCAG AA | Gradients navy→blue only; gold carries dark text |
| R4 | Borders #DEDEDE on white (1.35:1) used on inputs | 3:1 for UI components | Inputs use `outline` #767A84 (4.30:1); light borders only for decoration |
| R5 | Token persisted in `localStorage` via `redux-persist` | httpOnly cookies, no tokens in browser storage | Nothing persisted; cookies only |
| R6 | Balances as floats (`toLocaleString()` + ".00") and `initialDeposit` set by admin | Integer cents; no balance editing | Ledger-derived cents and `formatCents` |
| R7 | Artificial 0.8–2 s loader before every page | Nothing pretends to load | Skeletons only while loading |
| R8 | Sidebar from 1024 px, hamburger overlay below | MD3 nav bar / rail / sidebar | §7 |
| R9 | 36–40 px icon buttons and some 40 px buttons | 48 px targets | Overrides in the theme |
| R10 | "Bank-Level Security" and "24/7 Support" claims on the login | Nothing implying a real bank | Neutral points (§8) |
| R11 | Wire transfer form asks for a routing number | Only the fake routing number | External accounts are simulated; routing always the fake number; no wire product in scope |
| R12 | Exchange-rate table on the landing page | No real-looking financial data | Dropped |

## 13. Public site and auth pages, Phase 7A

Owner decision 2026-12-21. The landing page, four new public pages and the sign-in pages take a **two-mode, full-bleed** design language from an outside analysis of a fintech's marketing site ([docs/reference/revolut-design-md](reference/revolut-design-md/README.md), MIT, kept as a record; design language only, never its brand). **This section is the source of truth, not the reference.** Tavren Holt's own colours (§2) stay; the reference's violet is never used. The signed-in member app and the staff console are unchanged (light, Q12): no theme toggle, no `prefers-color-scheme` switch; task 8 of Phase 7A proves it with pictures compared pixel by pixel.

### 13.1 What we take, and how it maps to MUI

| Reference idea | Tavren Holt in MUI |
|---|---|
| Two modes: true-black storytelling bands and white catalogue bands, switched full-bleed with no soft transitions | `Band` component (`tone="dark"` on `canvasDark` #000000 or `tone="light"` on `surface` #FFFFFF / `surfaceContainer`), full width, content in a `Container` of max 1280 px |
| Oversized display type, weight 500, line height 1.0, tight tracking | `PublicType` sizes on Geist (§13.4), `clamp()` so nothing clips at 320 px |
| Pill buttons, at least 48 px | `PillButton` (`shape.full`, min height 48, 56 for the hero pair), four tones (§13.3) |
| Cards with 20 px corners and 32 px padding, flat | `PublicCard`: `shape` 20 px, padding 32 (24 on phones), 1 px `outlineVariant` border on light bands, `surfaceElevatedDark` with no border on dark bands; no shadow anywhere on public pages |
| 12 px inputs at 56 px | Auth pages only: `OutlinedInput` corners 12 px, 56 px high, the 3:1 `outline` border (R4) kept |
| Product mockups as the hero object, no captions | `PhoneMockup`: our own React components with fixed fake data inside a device frame drawn in CSS (§13.7) |
| Dark header and footer | `PublicHeader` (64 px, sticky, `canvasDark`) and `SiteFooter` (`canvasDark`, link columns) |
| Generous band padding | 88 px top and bottom on desktop, 64 px on phones |

### 13.2 What we don't take (continues §12's list)

| # | Reference does | Rule | What we do |
|---|---|---|---|
| R13 | Its brand name, glyph, wordmark and copy ("Banking & Beyond", member counts) | Design language only, never the brand | Our own logo (§15); our own words; a safeguard test refuses the name, its font and its plan names in `src` and `public` |
| R14 | Plan cards and subscription tiers (Standard, Plus, Premium, Metal, Ultra), a featured violet card | No plans exist here | Account cards only (checking, savings, share certificate); one highlighted card carries the gold stamp |
| R15 | Metal card art, phone photography, app-store download tiles | No real product, device or person; there is no app | CSS-drawn device frame around our own components; no download tiles; no stock photos |
| R16 | Violet `#494fdf` as the stamp; eight saturated accents | Our colours | Gold #D9A92B is the stamp (dark text only); navy for actions on white |
| R17 | 36 px pill chips | 48 px targets | No chips used as targets; anything that can be pressed is at least 48 px |
| R18 | Faint hairline input borders | 3:1 for UI parts (R4) | `outline` #767A84 on inputs |
| R19 | Aeonik Pro (proprietary) and Inter | Self-hosted fonts, no new host (CSP) | Geist only, weights 500 and 600 for display |
| R20 | Footer with regulatory disclosure, legal and social links, language switcher | No regulator claims; no links to things that don't exist | Links to our five public pages, Sign in and Open an account; one plain line that it's a student portfolio project |
| R21 | Claims of scale and trust | No claims a student project can't make | No counts, awards, ratings, testimonials, press logos, "bank-level", "24/7" |
| R22 | Hero sizes up to 136 px | Nothing clips or scrolls sideways at 320 px or 200% text | `clamp()` sizes with a 40 px floor (§13.4) |

### 13.3 Tokens for the dark bands, and accent use

Exported from `src/theme/tokens.ts` as `darkBandTokens`; every pair below is recomputed by `tests/unit/theme/contrast.test.ts`. Light bands use the existing light tokens (§2).

| Token | Hex | Use |
|---|---|---|
| `canvasDark` | #000000 | Dark bands, the public header and footer, the auth brand panel |
| `surfaceElevatedDark` | #16181A | Cards on dark bands, the mockup's screen frame |
| `onDark` | #FFFFFF | Text and icons on dark; the main pill on dark; the focus ring on dark |
| `onDarkMuted` | #B4B9C2 | Secondary text on dark |
| `hairlineDark` | #2E3135 | Decorative dividers on dark only (never a boundary that carries meaning) |

| Pair | Ratio | AA |
|---|---|---|
| onDark on canvasDark | 21.00 | ✓ |
| onDark on surfaceElevatedDark | 17.80 | ✓ |
| onDarkMuted on canvasDark | 10.66 | ✓ |
| onDarkMuted on surfaceElevatedDark | 9.04 | ✓ |
| tertiary (gold) on canvasDark | 9.66 | ✓ |
| canvasDark on tertiary (text on gold) | 9.66 | ✓ |
| tertiary (gold) on surfaceElevatedDark | 8.19 | ✓ |
| primary (navy) on surface (text on white) | 11.27 | ✓ |
| onPrimary on primary (navy pill) | 11.27 | ✓ |
| canvasDark on onDark (black text on the white pill) | 21.00 | ✓ |
| focus ring onDark on canvasDark (UI) | 21.00 | ✓ (≥ 3) |
| focus ring secondary on surface (UI) | 6.41 | ✓ (≥ 3) |

Accent use:
- **On dark bands** the main action is a **white pill with black text**, the second an **outlined white pill** (white text, 1 px white border). The focus ring is 3 px `onDark` with a 2 px offset (secondary #3A55C4 is only 3.28:1 on black, too close to the limit).
- **On white bands** the main action is a **navy pill with white text**, the second an **outlined navy pill**; the focus ring stays `secondary`.
- **Gold is the stamp:** the logo's coin, one highlighted card (a gold top edge and a gold badge with dark text), small badges with dark text, the check marks on the auth brand panel. Gold never carries white text; navy never carries text on black.

### 13.4 Public type scale (Geist)

| Role | Size | Line height | Tracking | Weight |
|---|---|---|---|---|
| Hero headline (`h1` on `/`) | `clamp(40px, 7vw + 1rem, 96px)` | 1.02 | −0.02em | 600 |
| Page hero headline (`h1` on the four pages) | `clamp(36px, 5vw + 1rem, 72px)` | 1.05 | −0.02em | 600 |
| Section title (`h2`) | `clamp(32px, 4vw + 1rem, 56px)` | 1.08 | −0.015em | 600 |
| Card title (`h3`) | 24 px (1.5rem) | 1.25 | −0.01em | 600 |
| Marketing prose | 18 px (1.125rem) | 1.56 | 0 | 400 |
| Body elsewhere | 16 px | 1.5 | 0 | 400 |
| Pill label | 16 px | 1.5 | 0 | 600 |

Headings wrap by word (`overflow-wrap: anywhere` only as a last resort); proven at 320 px and at 200% text size by the walkthrough (no sideways scroll, nothing clipped). Found by that step (2026-12-21): at 200% the header was 46 px wider than a 1440 px window and two feature cards cut their titles off. The header now takes a second row when its content needs one (until Phase 7B also between 840 and about 980 px at normal size; now one row there, §13.6), and card grids drop a column when one would be narrower than 15rem.

### 13.5 Shapes, spacing, layout

- Pills `shape.full`, min height 48 px (56 px for the hero pair), padding 0 28 px; cards 20 px corners, padding 32 px (24 px under 600 px), no shadow; auth inputs 12 px corners, 56 px high.
- Band padding 88 px (desktop) / 64 px (phone); content max width 1280 px; grids 3-up desktop, 2-up from 600 px, 1-up on phones.
- Scoped: a `PublicScope` wrapper (component overrides through nested selectors, not a second theme) is used only by the `(landing)` and `(auth)` layouts and the staff `(auth)` layout. The root theme, the member app and the staff console don't change.

### 13.6 Header, footer, pages

- **Header** (`PublicHeader`, every public page): `canvasDark`, 64 px, sticky; the logo left (our own SVG, R1, §15); links **Accounts and rates, Features, Security, Help** (the current one with `aria-current="page"`); right "Sign in" (outlined white pill) and "Open an account" (white pill). Below 1000 px (`publicHeaderWidePx`; `md`, 840 px, until Phase 7B, which left two rows up to about 980 px) the links and both actions go into a right-hand `Drawer` from a 48 px menu button: focus kept in the drawer, Escape closes it and focus returns to the button, the drawer leaves room at the bottom for the footer line. On phones the header shows the wordmark and the menu button only.
- **Footer** (`SiteFooter`, the landing pages only, §9): `canvasDark`, the wordmark, two link columns ("Explore": the four pages and Home; "Your membership": Sign in, Open an account), and one line in `onDarkMuted`: "Online banking for Tavren Holt members." (2026-12-21, §13.9) No social, legal or regulator links. The footer line (`SiteNotice`) stays below it, unchanged in look and place.
- **Addresses** (checked against `config.app.memberPaths`, `signedOutOnlyPaths`, `mfaPath` and every staff path; none is a member or staff path or a prefix of one followed by "/"): `/accounts-and-rates`, `/features`, `/security-center` (`/security` is the member's Security page), `/help`. Each: the header and footer, one `h1`, metadata whose description starts with the footer sentence (`describePage`), noindex, a dark hero band and light content bands.
- **Numbers:** every rate, fee, limit and term on a public page is read on the server from `src/lib/server/config` (`publicFacts()` in `src/lib/server/public-site/facts.ts`) and passed to the page; the copy in `src/resources/public-site.ts` and `src/resources/landing.ts` takes them as arguments and types none. "Interest rate" with the APY beside it, never APR.
- **Landing (`/`):** dark hero (headline, one sentence, "Open an account" and "Sign in", the mockup); then alternating bands: Accounts (checking, savings, share certificate, the real rates, link to Accounts and rates), What members can do (link to Features), Security in plain words (link to Security), three short questions (link to Help), and a closing dark band with the two actions. The stats band is gone. Every section is labelled by its heading; one `h1`.

### 13.7 The mockup

`PhoneMockup`: a device frame drawn in CSS (rounded `shape` 28 px, `surfaceElevatedDark` bezel), holding our own components built for it with fixed fake data: an invented first name, "Checking ••••4821" and "Savings ••••7730", two balances, two activity rows and a notification badge. No Member number, no routing number, no real name, no full number. It is **inert** (`inert` attribute: no focus, no links, nothing to press) and is **one image** for assistive technology: `role="img"` with a short text alternative ("A phone showing the Tavren Holt app: a checking balance, a savings balance and recent activity"; 2026-12-21, §13.9); its contents are hidden from the accessibility tree. Its amounts are fake and never come from, or go to, the real app.

### 13.8 Motion (owner addition, 2026-12-21)

The landing page and the four public pages move a little; the auth pages' forms and fields, the footer line and every signed-in member and staff page never move. Plain CSS and the browser's own APIs (`IntersectionObserver`), no package, CSP unchanged. **Transform and opacity only**, so nothing shifts the layout.

| What | Where | Trigger | Duration and easing |
|---|---|---|---|
| Hero headline, sentence, actions (and the mockup) fade and rise 16 px | every public page's hero | page load, once | 600 ms, `cubic-bezier(0.2, 0, 0, 1)`, staggered 0 / 80 / 160 / 240 ms |
| Mockup sequence: balance appears, an activity row slides in 24 px, the notification badge appears | `/` and `/features` mockups | page load | one cycle of 2.4 s, played twice (4.8 s in all), then it rests on its last frame |
| Bands fade and rise 24 px | every Tavren Holt the hero | first time it scrolls into view (`IntersectionObserver`, 10% visible), never again | 500 ms, same easing |
| Pill hover (colour) and press (scale 0.98) | pills and header links | hover, press | 150 ms |
| Help questions: the answer fades and rises 8 px on open, fades out before closing | `/help` | press or Enter/Space | 200 ms open, 150 ms close |
| Phone drawer slides in from the right | public header below 1000 px | menu button | MUI's own 225 ms |

- **Without JavaScript or before it runs** everything is visible: the server-rendered page has no hidden state. A band is set to its "before" state by the script only when it is below the window and the browser supports `IntersectionObserver`; a band already in view on load is never hidden.
- **The mockup plays at most 4.8 s** and then stops: WCAG 2.2.2 (Pause, Stop, Hide) needs a pause control for anything that moves on its own for more than 5 seconds, so there is no endless loop.
- **`prefers-reduced-motion: reduce`:** nothing moves. Hero items, bands and the mockup show their final state at once (`animation: none`, no "before" state set), hover and press keep their colour change only, the Help answers open and close at once.
- No auto-rotating carousel, no autoplay video, no parallax, nothing that flashes.
- The walkthrough checks pages after motion has ended: it scrolls each band into view and waits for every animation to finish (`document.getAnimations()`), never a fixed sleep.

### 13.9 Wording: no test, simulation or "made up" in the UI (owner, 2026-12-21, 01:21)

The owner may offer the product to a financial institution, so every page (public, auth, member, staff, error, not-found), every email, message, label, helper and error text, page title and description, the drawn check and the mockups read as a credit union's own. No word users see calls the product, its money or its data a test, a sample, simulated, fake, made up, mock, dummy, fictional, fictitious, invented, practice or pretend, or says it isn't real. Replaced from the Phase 7A prompt: the landing's "honest framing", the Help question "Is Stallion Crest a real bank?", the Help line about no support line, the Security page advice about made-up details, and §8's brand points.

- **Kept exactly:** the footer line "Tavren Holt" on every page, in emails and on printed statements, and at the start of every page description (SAFE-001, SAFE-002): the only text allowed to say so. Also kept: noindex, no regulator terms, the fake routing numbers, the code names that hold "demo" or "sample" and are never shown (ids, test ids, API paths, stored codes).
- **The other guardrails stay:** no claims the app can't back (insurance, regulators, awards, customer counts, "bank-level"), every number from config, no other company's brand.
- **The drawn check** carries no watermark (owner, 2026-12-21: the proposed "VOID" would read as a check that can't be deposited); the footer line stays printed on both sides. Memo "For mobile deposit", "AUTHORIZED SIGNATURE" under the signature line, "Check no." on the back; downloads are named `check-front.png` and `check-back.png`.
- **Settled by the owner in Phase 7B (§14):** the phone field's helper and error state the rule, and only a check the app made can be deposited, because there is nothing to upload. Before that: **rules left unexplained to the user until the owner decides (Phase 7B):** the phone field accepts only 555-0100 to 555-0199 (helper "For example, 212-555-0142.", error "Enter a valid phone number"); only the check the app draws for the member can be deposited ("Get a check to deposit", refusal "This check can't be accepted"); the sign-up checkbox no longer says why details are made up ("I confirm the details I've entered are correct.", error "Confirm that your details are correct").
- **Tests:** `tests/support/banned-words.ts` holds the list; the unit safeguard test scans every string, template and JSX text in `src`, every file in `public` and every page address, with only exact code names excepted; the walkthrough's check of every page (`safeguardProblems`) refuses the same words in what is shown, its title, description and accessible names, the footer line taken out first.
- README.md and the docs may still describe the project honestly; this rule is for the UI.

## 14. Account opening, linked accounts and checks (Phase 7B, 2026-12-21)

All text follows §13.9 (no word that calls anything a test or made up) and no form carries a notice of its own.

### 14.1 Sign-up (`/sign-up`)
- One page, five steps: **About you**, **Contact**, **Work and membership**, **Password**, **Review and agree**. Above the heading "Step 2 of 5" in words (no progress bar that only colour explains). A new step moves focus to its heading. "Back" (text button) and "Continue" (the filled pill), full width and stacked under 600 px.
- A refused step moves focus to its first wrong field; each error is under its field and named by it (`aria-describedby`), announced once by that focus. An answer from the server that names a field opens that field's step.
- **Social Security number:** helper "9 digits", dashes added while typing, hidden as dots by default with a "Show" and "Hide" eye button (48 px, `aria-pressed`), `inputMode="numeric"`, `autocomplete="off"`, no name a browser would fill in.
- **Citizenship**, **employment**, **eligibility:** radio groups with a `legend`, 48 px rows. "Neither" shows "Online opening is for US citizens and permanent residents." as that group's error on Continue. **Occupation** appears under "Employed" and "Self-employed" only.
- **Review:** a description list per step with an "Edit" button named by its step ("Edit contact"); the number as "•••-••-1234", read as "ending in 1234"; the password only as "Set". Two checkboxes; "Read what this means" is a disclosure button that opens the consent text in place. Then "Open my membership".
- **Not opened** (after the code): a page state with the heading "We can't open your membership online with these details." and "Start again". The same for every cause.

### 14.2 Your details (`/security/details`, linked from the Security page) and Home
- Read only, two groups of description lists (Contact; Identity and membership). Phone, address and names as stored; the number as "•••-••-1234".
- While details are missing: the same fields as in sign-up, one form, "Save my details". Home shows a card "Finish your details" with one sentence and a button to it, under the greeting; it goes once done.
- **Staff member view:** the new rows sit in the existing details card, in the same words.

### 14.3 Linked accounts and checks
- **Link an account** (`/move-money/linked-accounts/new`): "Find your bank" (`Select`) or "Routing number"; either fills in the other, and the bank's name is shown beside the number and announced (`role="status"`). Type (radio), account number and "Account number again" (paste allowed), nickname. Review: bank, type, "•••• 4021". Then done.
- **Deposit a check:** "Get a check to deposit" with an amount, or one that is still waiting. Then the check itself, front and back, in an outlined card each, drawn as SVG that scales to the card's width, with "Zoom in" and "Zoom out" in a scrollable, focusable region, and "Read the check as text", a description list with every value. The SVG has `role="img"` and a short name; the list carries the content. Then the account and the amount, review, done.
- **The drawing** is one component for member and staff: paper `#eef4f1`, frame `#2f5d50`, ink `#1b2b26` (as the old one), the footer line on both sides. Text in the SVG scales with it, so at 320 px the zoom and the text version carry it.
- **Narrow screens and 200% text (found by 7B step 14):** the labels of the linking and deposit fields always stand above the field, because a long one was cut off inside it. The detail lists put label over value where the list itself is narrower than 26 rem (a container query), so also with large text and in a narrow card. The member's top bar wraps to a second row when its buttons don't fit, and the bottom navigation's icons stay 24 px while its labels grow only as far as five fit side by side (3.4% of the width). City, state and ZIP: the city has a row of its own.
- **Staff review:** the same drawing in place of the images; the note "This check was deposited before and rejected on Dec 21, 2026." replaces the duplicate warning.

## 15. The Tavren Holt logo (owner, 2026-12-21, Phase 7C)

The owner's mark, drawn exactly, in a 48 × 48 box (`viewBox="0 0 48 48"`):
- **T:** `<path d="M5 7H43V16H29V42H20V25C20 20 16.5 16 11.5 16H5Z"/>`, a solid T whose stem meets the bar with a curved inner corner on the left. `#1B3A6B` (navy, `primary`) on light surfaces, `#FFFFFF` on dark ones.
- **Coin:** `<circle cx="37" cy="25.5" r="5.5"/>` under the right arm, `#D9A92B` (gold) on both.
- **Word:** "Tavren Holt" as text beside the mark: Geist, weight 600, letter spacing −0.02em, navy on light, white on dark; 1.0625rem with the 28 px mark (`size="small"`), 1.25rem with the 36 px one.
- No frame, shield, crest, gradient or shadow. **Clear space** at least the coin's width (11 of the 48 units) on every side: the T leaves 5 units at its sides, and `Logo` adds 6 more (`mark × 6 ÷ 48` px of padding), so nothing comes closer.
- **The mark alone** (`<Logo markOnly />`, `role="img"`, named "Tavren Holt") where the whole logo doesn't fit; the browser icons are the mark alone.

| Where | What |
|---|---|
| `src/components/shared/Logo.tsx` | Every logo on a page: public header and footer, auth brand panel and strip, the form-only auth pages, the member navigation, the staff top bar (28 and 36 px, navy and white). |
| Card face (`CardFace`) | The white logo, 28 px, on the card's navy gradient. |
| Phone mockup | Shows no logo (unchanged). |
| `src/app/favicon.ico` | 16, 32 and 48 px, the navy mark on a clear background. |
| `src/app/icon.svg` | The mark, navy, and white when the browser asks for dark (`prefers-color-scheme`). |
| `src/app/apple-icon.png` | 180 px, the white mark with the gold coin on navy, at 73% of the box so the rounded corners never touch it. |

Looked at on white and black at 16, 24, 28, 36 and 180 px before it was used (2026-12-21): at 16 px the bar, the stem and the coin stay apart (the coin is about 4 px across), so the drawing is the same at every size; nothing was thickened.

## 16. Cash at the counter (Phase 7C, 2026-12-21)

Staff console only; members see only what posted (D109). Same components, tokens and rules as the reversal pages (§11, Phase 6B).
- **Member view** (`/staff/members/[publicId]`): for roles with `CashPost`, two outlined buttons under the accounts, "Deposit cash" and "Withdraw cash", each a link to `/staff/members/[publicId]/cash/new?direction=deposit|withdrawal` (a form on its own route, like a reversal). Support sees neither.
- **The form:** the member's name as the heading's second line; the account (radio buttons, 48 px rows, of the member's open checking and savings only: "Checking ••••1234 · $1,000.00 available"; never a certificate); deposit or withdrawal (two radio buttons, the one from the address chosen; a locked member's withdrawal shows why instead of the fields); amount and "Amount again" (two money fields; they must match, "The two amounts don't match"; any amount from $0.01, no limit shown (a withdrawal up to the available balance; owner, 2026-12-25), letters refused, errors under the field); an optional "Note for staff" through the shared `NoteField` (500 characters, "Members never see this note."); for a withdrawal only, a required checkbox "I've checked the member's ID." ("Check the member's ID before paying out cash." when it is left empty). Continue opens the **review** step: the member's name, the account, Deposit or Withdrawal, the amount, "Available now" (the balance before), and either "Posts now" or, on a coloured note, "A second Manager must approve this." / "A Manager must approve this." (from the quote, D108; the server judges again). Back keeps the values. "Deposit $500.00" / "Withdraw $1,200.00" submits once (the button is busy, the key is kept through Back and reload, as Move money).
- **Done:** posted: "Cash deposit posted", the reference, "Available now $1,500.00", links to the member and to the Cash page. Waiting: "Waiting for another Manager" (the requester is a Manager) or "Waiting for a Manager" (a teller), "Nothing moves until then.", a link to the request. A refusal is an alert that takes focus (the reason in words: not enough available naming the amount, over a limit naming what is left today, the member locked, the account not open).
- **Cash page** (`/staff/cash`, "Cash" in the staff navigation after Reversals, for roles with `CashPost`): today's totals first, three figures in a row (a column on phones): "Cash in today", "Cash out today", "Difference" (tellers: "Your cash today"; Managers: "Everyone's cash today"). Then tabs: tellers "Your requests"; Managers "Waiting for approval (3)" (oldest first) and "All". Rows: the amount (right-aligned, tabular, never clipped), Deposit or Withdrawal, the member's short name and masked account, who asked and when, the status as a chip with words ("Posted", "Waiting", "Rejected", "Cancelled"). 20 a page, "Show more".
- **One request** (`/staff/cash/[id]`): the details (member, account, direction, amount, who asked, when, the ID check for a withdrawal, the note), the effect on the account ("Available $3,000.00 → $1,800.00"), the decision so far. Managers who didn't ask see "Approve" (contained) and "Reject" (outlined) with a confirm dialog each (reject: a reason and a note, required for Other); the requester sees "Cancel request" while it waits and, if a Manager, the sentence "You asked for this, so another Manager must approve it." with no approve control.
- **Staff home:** a "Cash" card like the other tools ("Deposit and withdraw cash for members, and see today's totals." for tellers; "Approve cash requests and see today's totals." for Managers).
- Phone and desktop, 48 px targets, nothing clipped at 320 px or at 200% text (long names wrap, amounts stay on one line), focus moves to a refusal, the staff navigation wraps to one more row on a phone with the new item.


## 17. Emails (owner, 2026-12-26)

One template for every email (`src/lib/server/email/template.ts`), in the app's colours (§2):
- A white card, at most 600 px wide, on `surfaceContainer`; the full width on phones.
- **Header:** a `primary` band with the logo's mark (white T, gold coin, §15) and the name in white, and a 4 px `tertiary` line under it.
- **Body:** a headline (24 px, `primary`), then the text (16 px, `onSurface`). A 6-digit code stands in a `primaryContainer` box, 34 px and spaced, so it is easy to read and copy.
- **Footer:** the support address, "We'll never ask you for your password or a code.", then the footer line (§9), always last.
- No links or buttons: a member learns that our emails never ask them to click. The name is text, so the header still reads right where images are off.
- Tables and inline styles only: mail apps ignore most other CSS.
