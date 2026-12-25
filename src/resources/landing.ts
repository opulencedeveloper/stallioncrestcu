import type { PublicFacts } from "@/types/public-site";
import { BRAND } from "@/constants/brand";

// Landing page copy (design.md §13.6). True today; every number comes from
// config through `facts` (D85), none is typed here. No regulator names or
// claims, no claims a student project can't make.
export const landingContent = (facts: PublicFacts) => ({
  hero: {
    eyebrow: "Online banking",
    title: "Banking that counts every cent.",
    body: "Checking, savings and share certificates, with every balance worked out from a double-entry ledger. Open a membership online with an email address where you can receive your code.",
    primary: "Open an account",
    secondary: "Sign in",
  },
  accounts: {
    title: "Three accounts, one ledger",
    intro:
      "Every balance is worked out from the ledger, entry by entry, so the number you see is the one the ledger holds.",
    items: [
      {
        key: "checking",
        title: "Checking",
        body: `Your everyday account, with a debit card, history, statements and overdraft protection from savings. A ${facts.checking.fee} monthly fee unless the month's average daily balance is ${facts.checking.waiverAverage} or more.`,
        figure: facts.checking.fee,
        figureLabel: "monthly fee, waived over the average",
      },
      {
        key: "savings",
        title: "Savings",
        body: `Interest worked out every day and paid on the 1st of the month. Interest rate ${facts.savings.rate}, APY ${facts.savings.apy}.`,
        figure: facts.savings.apy,
        figureLabel: "annual percentage yield (APY)",
      },
      {
        key: "certificate",
        title: "Share certificate",
        body: `Term ${facts.certificate.term}, at a locked rate: Interest rate ${facts.certificate.rate}, APY ${facts.certificate.apy}. Open one with ${facts.certificate.min} up to ${facts.certificate.max}.`,
        figure: facts.certificate.apy,
        figureLabel: "annual percentage yield (APY)",
        highlight: "Locked rate",
      },
    ],
    link: "See accounts and rates",
  },
  features: {
    title: "Everything a member can do",
    items: [
      {
        title: "Move money",
        body: "Between your own accounts at once, to another member by email or Member number, and to or from your accounts at other banks.",
      },
      {
        title: "Pay bills",
        body: "Pay your billers now, on a date, or on a schedule that repeats.",
      },
      {
        title: "Cards",
        body: "A virtual debit card with a masked number. Freeze it, set a PIN, or report it lost.",
      },
      {
        title: "Check deposit",
        body: "Get a check in the app and deposit it. A staff member reviews it.",
      },
      {
        title: "Notifications",
        body: "A notification center for money, cards and sign-ins, with an email for the ones that matter most.",
      },
      {
        title: "Statements",
        body: "Monthly statements you can print, and every transaction as a CSV file.",
      },
    ],
    link: "See all features",
  },
  security: {
    title: "Security, in plain words",
    points: [
      "Passwords are stored as one-way hashes, never as text.",
      "Two-factor sign-in with an authenticator app, and recovery codes if you lose it.",
      "Too many wrong passwords lock sign-in for a while, without saying whether an account exists.",
      "No staff member can set or type a balance. Money moves only through the ledger, with an audit trail.",
    ],
    link: "How we protect members",
  },
  questions: {
    title: "Questions",
    items: [
      {
        q: "How is savings interest paid?",
        a: `It is worked out every day and paid on the 1st of the month: Interest rate ${facts.savings.rate}, APY ${facts.savings.apy}.`,
      },
      {
        q: "What do I enter when I sign up?",
        a: "Your name, date of birth, Social Security number, address, phone and work, and an email address where you can receive your code. You get a Member number when your membership opens.",
      },
      {
        q: "Where is my code?",
        a: `In the mailbox of the address you signed up with. It has ${facts.signIn.codeDigits} digits and works for ${facts.signIn.codeMinutes}.`,
      },
    ],
    link: "More answers in Help",
    contact: "Still have a question? Email us at",
    email: BRAND.SUPPORT_EMAIL,
  },
  closing: {
    title: "Open a membership online.",
    body: "Checking and savings from the first day, and a Member number of your own.",
    primary: "Open an account",
    secondary: "Sign in",
  },
  mockup: {
    label:
      `A phone showing the ${BRAND.NAME} app: a checking balance, a savings balance and recent activity`,
  },
});
