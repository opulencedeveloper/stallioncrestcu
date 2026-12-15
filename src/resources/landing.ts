// Landing page copy (design.md §1). No regulator names or claims, no real
// rates or market data: every number here is demo configuration.
export const heroContent = {
  eyebrow: "Demo credit union",
  title: "Banking that works like the real thing, with none of the real money.",
  body: "Stallion Crest is a portfolio demo of a US credit union's online banking. Open a membership with fake details, move simulated money and see how a real ledger keeps every cent in place.",
  primaryCta: "Open a demo account",
  secondaryCta: "Sign in",
  note: "Everything here is simulated. Never enter real personal or financial information.",
};

export const statsContent = {
  label: "Demo at a glance",
  items: [
    { value: "$0.00", label: "real money moved", isAmount: true },
    { value: "100%", label: "simulated transactions", isAmount: false },
    { value: "0", label: "real bank connections", isAmount: false },
    { value: "48 px", label: "minimum touch targets", isAmount: false },
  ],
};

export const productsContent = {
  title: "Accounts and tools in the demo",
  intro: "Each one follows the rules a real credit union uses, run on simulated money.",
  items: [
    {
      key: "checking",
      title: "Checking",
      body: "Everyday account with a virtual demo debit card. Monthly fee of $5.00 (demo), waived with an average daily balance of $500.00 or more.",
    },
    {
      key: "savings",
      title: "Savings",
      body: "2.00% interest rate (demo), accrued daily and posted monthly by a scheduled job.",
    },
    {
      key: "certificate",
      title: "Share certificate",
      body: "12-month term at a 3.50% interest rate (demo). Arrives in a later phase.",
    },
    {
      key: "transfers",
      title: "Transfers",
      body: "Between your own accounts, to other demo members, and simulated payments that move through pending, processing and posted.",
    },
    {
      key: "cards",
      title: "Demo cards",
      body: "Masked card numbers only, with freeze, unfreeze and report-lost flows. Never a usable card number.",
    },
  ],
};

export const howItWorksContent = {
  title: "How it works",
  steps: [
    { title: "Apply with fake details", body: "Every identity field is demo data. You get a generated Demo ID instead of a Social Security number." },
    { title: "Verify in the demo inbox", body: "No real email is sent. Your 6-digit code appears in this browser's demo inbox." },
    { title: "Explore simulated banking", body: "Accounts open with a labeled demo opening deposit once the ledger arrives in the next phase." },
  ],
};

export const faqContent = {
  title: "Questions",
  items: [
    { q: "Is Stallion Crest a real bank?", a: "No. It is a demo project. There is no real money, no real bank connection and no insurance of any kind." },
    { q: "What should I enter when I sign up?", a: "Only fake details. The form accepts fictional phone numbers (555-0100 to 555-0199) and gives you a Demo ID instead of an SSN." },
    { q: "Where is my verification code?", a: "In the demo inbox, which shows only messages for sign-ups started in this browser. Nothing is sent to a real address." },
    { q: "Can anyone change my balance?", a: "No. Balances only change through ledger transactions with an audit trail; staff can never type or set a balance." },
  ],
};

export const ctaContent = {
  title: "Try the demo",
  body: "It takes about a minute, with fake details only.",
  action: "Open a demo account",
};
