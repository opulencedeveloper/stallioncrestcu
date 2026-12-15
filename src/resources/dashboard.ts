export const dashboardContent = {
  title: "Home",
  greeting: (name: string) => `Welcome, ${name}`,
  memberNumberLabel: "Member number",
  memberSince: "Member since",
  accountsTitle: "Your accounts",
  accountsPending:
    "Checking and savings accounts are not open yet, so there are no balances to show.",
  security: "Security",
  signOut: "Sign out",
  signingOut: "Signing out…",
  loading: "Loading your profile",
};

export const demoInboxContent = {
  title: "Inbox",
  intro:
    "This page shows messages for sign-ups started in this browser, plus reset codes and security emails for accounts this browser has signed in to. Each one stays for one hour. No real email is sent.",
  empty: "No messages yet. Codes and security emails for this browser will appear here.",
  refresh: "Refresh",
  to: "To",
  sent: "Sent",
  backToVerify: "Back to email verification",
  backToReset: "Back to password reset",
  loading: "Loading messages",
};
