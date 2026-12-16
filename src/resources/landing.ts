// Landing page copy (design.md §1). No regulator names or claims, no real
// rates or market data: every number here is this project's own setting.
export const heroContent = {
  eyebrow: "Student project",
  title: "Banking that works like the real thing, with none of the real money.",
  body: "Stallion Crest is a student's version of a US credit union's online banking. Open a membership with made-up details and see how a real ledger keeps every cent of simulated money in place.",
  primaryCta: "Open an account",
  secondaryCta: "Sign in",
  note: "Everything here is simulated. Never enter real personal or financial information.",
};

export const statsContent = {
  label: "At a glance",
  items: [
    { value: "$0.00", label: "real money moved", isAmount: true },
    { value: "100%", label: "simulated transactions", isAmount: false },
    { value: "0", label: "real bank connections", isAmount: false },
    { value: "48 px", label: "minimum touch targets", isAmount: false },
  ],
};

export const productsContent = {
  title: "Accounts",
  intro: "Each one follows the rules a real credit union uses, run on simulated money.",
  items: [
    {
      key: "checking",
      title: "Checking",
      body: "An everyday account with its full history, filters, monthly statements and a CSV export.",
    },
    {
      key: "savings",
      title: "Savings",
      body: "Interest rate 2.00%. Interest is not calculated yet.",
    },
    {
      key: "certificate",
      title: "Share certificate",
      body: "Planned: a 12-month term at an interest rate of 3.50%.",
    },
    {
      key: "transfers",
      title: "Transfers",
      body: "Between your own accounts, to other members, and to or from made-up banks, all inside this project.",
    },
    {
      key: "cards",
      title: "Cards",
      body: "Planned: masked card numbers only, with freeze, unfreeze and report-lost. Never a usable card number.",
    },
  ],
};

export const howItWorksContent = {
  title: "How it works",
  steps: [
    { title: "Apply with made-up details", body: "There is no Social Security number field. You get a generated Member number instead." },
    { title: "Verify your email", body: "Use an address you can read. We send it a 6-digit code, and it is the only real detail you give." },
    { title: "Explore simulated banking", body: "Checking and savings open with a simulated opening deposit, each with its history and statements." },
  ],
};

export const faqContent = {
  title: "Questions",
  items: [
    { q: "Is Stallion Crest a real bank?", a: "No. It is a student project. There is no real money, no real bank connection and no insurance of any kind." },
    { q: "What should I enter when I sign up?", a: "Only made-up details, apart from an email address that can receive your code. The form accepts fictional phone numbers (555-0100 to 555-0199) and gives you a Member number instead of asking for an SSN." },
    { q: "Where is my verification code?", a: "In the mailbox of the address you signed up with. It expires after 10 minutes, and you can ask for a new one after a minute. Look in the spam folder too." },
    { q: "Can anyone change my balance?", a: "No. Balances only change through ledger transactions with an audit trail; staff can never type or set a balance." },
  ],
};

export const ctaContent = {
  title: "Try it",
  body: "It takes about a minute, with made-up details and an email address for your code.",
  action: "Open an account",
};
