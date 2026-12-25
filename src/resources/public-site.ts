import { mfaContent, signInContent } from "@/resources/auth";
import type { PublicFacts } from "@/types/public-site";
import { BRAND } from "@/constants/brand";

// The four public pages, the public header and the footer (design.md §13.6,
// MEM-011). True to the app and the docs; every number comes from config
// through `facts` (D85), none is typed here. "Interest rate" with the APY, as the member pages say; no regulator
// names or claims; no claims a student project can't make.

export const PUBLIC_PAGES = {
  ACCOUNTS_AND_RATES: "/accounts-and-rates",
  FEATURES: "/features",
  SECURITY: "/security-center",
  HELP: "/help",
} as const;

export const publicNav = [
  { label: "Accounts and rates", href: PUBLIC_PAGES.ACCOUNTS_AND_RATES },
  { label: "Features", href: PUBLIC_PAGES.FEATURES },
  { label: "Security", href: PUBLIC_PAGES.SECURITY },
  { label: "Help", href: PUBLIC_PAGES.HELP },
] as const;

export const publicHeaderContent = {
  homeLabel: `${BRAND.NAME} home`,
  navLabel: "Main",
  menuLabel: "Menu",
  signIn: "Sign in",
  openAccount: "Open an account",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  menuTitle: "Menu",
};

export const publicFooterContent = {
  label: "Footer",
  columns: [
    { title: "Explore", links: [{ label: "Home", href: "/" }, ...publicNav] },
    {
      title: "Your membership",
      links: [
        { label: "Sign in", href: "/sign-in" },
        { label: "Open an account", href: "/sign-up" },
      ],
    },
  ],
  line: `Online banking for ${BRAND.NAME} members.`,
  contactLabel: "Contact us",
  email: BRAND.SUPPORT_EMAIL,
};

export const pageTitles = {
  accountsAndRates: "Accounts and rates",
  features: "Features",
  security: "Security",
  help: "Help",
};

export const pageDescriptions = {
  accountsAndRates:
    "Checking, savings and a share certificate, with their rates, fees and terms.",
  features: `What members can do in the ${BRAND.NAME} app.`,
  security: `How ${BRAND.NAME} protects a member's sign-in and money.`,
  help: "Answers about signing up, signing in, moving money and check deposits.",
};

export const accountsAndRatesContent = (facts: PublicFacts) => ({
  hero: {
    eyebrow: "Accounts and rates",
    title: "Know exactly what each account does.",
    body: "Three accounts, each with its rate, fees and terms written out, so you can check every one against the app.",
  },
  table: {
    title: "Rates at a glance",
    caption: `Rates for ${BRAND.NAME} accounts`,
    columns: ["Account", "Interest rate", "APY", "Monthly fee", "Term"],
    rows: [
      {
        account: "Checking",
        rate: "None",
        apy: "None",
        fee: `${facts.checking.fee}, waived at an average daily balance of ${facts.checking.waiverAverage}`,
        term: "None",
      },
      {
        account: "Savings",
        rate: facts.savings.rate,
        apy: facts.savings.apy,
        fee: "None",
        term: "None",
      },
      {
        account: "Share certificate",
        rate: facts.certificate.rate,
        apy: facts.certificate.apy,
        fee: "None",
        term: facts.certificate.term,
      },
    ],
    note: "Rates can change. A certificate keeps the rate of the day its term starts.",
  },
  checking: {
    title: "Checking",
    points: [
      `Monthly service fee: ${facts.checking.fee}. It isn't charged when the month's average daily balance is ${facts.checking.waiverAverage} or more, for the month the account opened, or when less than the fee is available on the 1st.`,
      "No overdraft fees and no fees for insufficient funds. A payment that would overdraw the account is refused.",
      "Overdraft protection, if you turn it on: when you send money to another member and checking is short, exactly the missing amount moves from your savings, with no fee.",
      "A virtual debit card, monthly statements you can print, and every transaction as a CSV file.",
      `A new membership starts with an opening deposit of ${facts.opening.checking}.`,
    ],
  },
  savings: {
    title: "Savings",
    points: [
      `Interest rate ${facts.savings.rate}, annual percentage yield (APY) ${facts.savings.apy}.`,
      "Interest is worked out every day on the day's balance and paid into the account on the 1st of the next month.",
      "The account page shows the interest earned this month and not yet paid, and the interest paid this year.",
      `A new membership starts with an opening deposit of ${facts.opening.savings}.`,
    ],
  },
  certificate: {
    title: "Share certificate",
    points: [
      `Term ${facts.certificate.term}. Interest rate ${facts.certificate.rate}, annual percentage yield (APY) ${facts.certificate.apy}, locked for the term.`,
      `Open one with ${facts.certificate.min} up to ${facts.certificate.max}, from checking or savings. Up to ${facts.certificate.maxOpen} open at once.`,
      "No money can be added or taken out during the term, except by closing the whole certificate.",
      `At maturity it renews for another ${facts.certificate.term}, or the money moves to checking or savings: your choice, which you can change until the day before. You are told ${facts.certificate.notice} before.`,
      `After a renewal there is a grace period of ${facts.certificate.grace}, when it can be closed without a penalty.`,
      `Closing early costs ${facts.certificate.penalty} of interest on the amount at the start of the term.`,
    ],
  },
  closing: {
    title: "Open checking and savings today.",
    primary: "Open an account",
    secondary: "Sign in",
  },
});

export const featuresContent = (facts: PublicFacts) => ({
  hero: {
    eyebrow: "Features",
    title: "Everything you need, in one app.",
    body: "Everything below works in the app today.",
  },
  groups: [
    {
      title: "Accounts and statements",
      items: [
        {
          title: "Balances you can trust",
          body: "Available and current balance on every account, worked out from the ledger, with holds explained.",
        },
        {
          title: "History",
          body: "Search, filters and a running balance on every account.",
        },
        {
          title: "Statements",
          body: "A statement for every month, ready to print, and a CSV export of any account.",
        },
        {
          title: "Disputes",
          body: `Dispute a payment you sent, or a fee, within ${facts.disputeDays}, and follow it until it's decided.`,
        },
      ],
    },
    {
      title: "Moving money",
      items: [
        {
          title: "Between your accounts",
          body: `At once, up to ${facts.limits.ownTransfer} a transfer.`,
        },
        {
          title: "To another member",
          body: `By email or Member number, up to ${facts.limits.memberPerTransfer} a transfer and ${facts.limits.memberPerDay} a day; ${facts.limits.newRecipient} in all to someone new in their first ${facts.limits.newRecipientHours}.`,
        },
        {
          title: "Other banks",
          body: `Link your accounts at other banks and move money in either direction, on business days, up to ${facts.limits.externalPerTransfer} a transfer.`,
        },
        {
          title: "Bill pay and schedules",
          body: `Pay billers up to ${facts.limits.billPayPerTransfer} a payment, now, on a date, or every week, two weeks or month.`,
        },
      ],
    },
    {
      title: "Cards",
      items: [
        {
          title: "A virtual debit card",
          body: "One for each checking account, shown with its last four digits only. There is never a full card number.",
        },
        { title: "Freeze and unfreeze", body: "One press, and back again." },
        {
          title: "PIN and lost cards",
          body: "Set or change a PIN; report a card lost and a new one comes at once.",
        },
      ],
    },
    {
      title: "Check deposit",
      items: [
        {
          title: "Checks made out to you",
          body: "Get a check made out to you, front and back, and deposit it in a few steps.",
        },
        {
          title: "Reviewed by staff",
          body: `Up to ${facts.checkDeposit.perCheck} a check and ${facts.checkDeposit.perDay} a day. A staff member approves or rejects it, and you're told.`,
        },
      ],
    },
    {
      title: "Notifications",
      items: [
        {
          title: "Notification center",
          body: "Every transfer, card change, deposit decision and sign-in alert in one list, with a link to what it's about.",
        },
        {
          title: "Email when it matters",
          body: "Security alerts, such as a sign-in from a new device, also arrive by email.",
        },
      ],
    },
    {
      title: "Sign-in security",
      items: [
        {
          title: "Two-factor sign-in",
          body: `Optional, with an authenticator app and ${facts.signIn.recoveryCodes} recovery codes.`,
        },
        {
          title: "Your sessions",
          body: "See where you're signed in and sign out other devices.",
        },
      ],
    },
  ],
  mockup: {
    label:
      `A phone showing the ${BRAND.NAME} app: a checking balance, a savings balance and recent activity`,
  },
  closing: {
    title: "Open a membership and try every feature.",
    primary: "Open an account",
    secondary: "Sign in",
  },
});

export const securityContent = (facts: PublicFacts) => ({
  hero: {
    eyebrow: "Security",
    title: "How members are protected.",
    body: "What the app really does to keep a member's sign-in and money safe, in plain words.",
  },
  closing: {
    title: "Turn on two-factor sign-in after you join.",
    primary: "Open an account",
    secondary: "Sign in",
  },
  sections: [
    {
      title: "Signing in",
      points: [
        "Passwords are stored as argon2 hashes, a one-way form that can't be turned back into the password.",
        `Two-factor sign-in, if you turn it on: a code from an authenticator app after your password, and ${facts.signIn.recoveryCodes} recovery codes for when you lose the app.`,
        `After ${facts.signIn.lockAfter} within ${facts.signIn.lockWithinMinutes}, sign-in is locked for ${facts.signIn.lockMinutes}. The message is the same whether or not an account exists.`,
        `You're signed out after ${facts.signIn.idleMinutes} without activity, and after ${facts.signIn.maxHours} at most.`,
      ],
    },
    {
      title: "Your devices",
      points: [
        "The Security page lists every place you're signed in, and signs out the other devices in one step.",
        "A sign-in from a new device sends an alert, in the app and by email.",
      ],
    },
    {
      title: "Your money",
      points: [
        "Every movement is a pair of entries in a ledger that is never edited; a correction is a new entry that reverses the old one.",
        "No staff member can set or type a balance. Staff actions go through the ledger, and large reversals need a second person.",
        "Every sign-in, payment and staff action is written to an audit trail that can't be changed.",
      ],
    },
  ],
  advice: {
    title: "What you can do",
    points: [
      "Use a password you don't use anywhere else.",
      "Turn on two-factor sign-in, and keep your recovery codes somewhere safe.",
      "Never share a code we send you, or your recovery codes, with anyone.",
    ],
  },
});

export const helpContent = (facts: PublicFacts) => ({
  hero: {
    eyebrow: "Help",
    title: "Answers to common questions.",
    body: "Open a question to read its answer.",
  },
  listTitle: "Questions by topic",
  closing: {
    title: "Ready to try it?",
    primary: "Open an account",
    secondary: "Sign in",
  },
  groups: [
    {
      title: "Getting started",
      items: [
        {
          q: "What do I need to sign up?",
          a: "Your name, date of birth, Social Security number and citizenship; your address, a phone number and an email address where you can receive your code; your work, and how you're eligible to join. Afterwards only the last four digits of your Social Security number are shown.",
        },
        {
          q: "What happens after I sign up?",
          a: `We send a ${facts.signIn.codeDigits}-digit code to your email. Once it's entered, your checking and savings open with opening deposits of ${facts.opening.checking} and ${facts.opening.savings}.`,
        },
      ],
    },
    {
      title: "Signing in and codes",
      items: [
        {
          q: "Where is my code?",
          a: `In the mailbox of the address you signed up with; look in the spam folder too. It works for ${facts.signIn.codeMinutes}, and you can ask for a new one after ${facts.signIn.resendSeconds}.`,
        },
        {
          q: "I forgot my password.",
          a: `Choose "${signInContent.forgot}" on the sign-in page. We email a code that works for ${facts.signIn.resetMinutes}. Once you've set a new password, every device is signed out and you sign in with the new one.`,
        },
      ],
    },
    {
      title: "Two-factor sign-in and recovery codes",
      items: [
        {
          q: "How do I turn on two-factor sign-in?",
          a: `On the Security page, scan the QR code with an authenticator app and enter its code. You then get ${facts.signIn.recoveryCodes} recovery codes, shown once.`,
        },
        {
          q: "I lost my authenticator app.",
          a: `Choose "${mfaContent.useRecovery}" after your password. Each recovery code works once.`,
        },
      ],
    },
    {
      title: "Locked out",
      items: [
        {
          q: "Why can't I sign in?",
          a: `After ${facts.signIn.lockAfter} within ${facts.signIn.lockWithinMinutes}, sign-in is locked for ${facts.signIn.lockMinutes}. Wait and try again, or reset your password.`,
        },
      ],
    },
    {
      title: "Moving money and limits",
      items: [
        {
          q: "How much can I send?",
          a: `Between your own accounts up to ${facts.limits.ownTransfer} a transfer. To another member up to ${facts.limits.memberPerTransfer} a transfer and ${facts.limits.memberPerDay} a day, and ${facts.limits.newRecipient} in all to someone new in their first ${facts.limits.newRecipientHours}. To another bank up to ${facts.limits.externalPerTransfer} a transfer and ${facts.limits.externalPerDay} a day; bill payments up to ${facts.limits.billPayPerTransfer} each and ${facts.limits.billPayPerDay} a day.`,
        },
        {
          q: "When does a transfer to another bank arrive?",
          a: "On business days only. The app shows the dates before you confirm; Saturdays, Sundays and Federal holidays aren't business days.",
        },
      ],
    },
    {
      title: "Check deposit",
      items: [
        {
          q: "Which check can I deposit?",
          a: `On the Deposit a check page, get a check for the amount you choose. It's made out to you and drawn on the page, front and back. Then choose checking or savings, type the amount shown on the check and submit. You can deposit up to ${facts.checkDeposit.perCheck} a check and ${facts.checkDeposit.perDay} a day.`,
        },
        {
          q: "When is the money available?",
          a: "After a staff member approves the deposit. The deposit's page shows when each part becomes available.",
        },
      ],
    },
  ],
});
