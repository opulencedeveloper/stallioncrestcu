import { ROUTES } from "@/constants/routes";

export const dashboardContent = {
  greeting: (name: string) => `Welcome, ${name}`,
  memberNumberLabel: "Member number",
  memberSince: "Member since",
  accountsTitle: "Your accounts",
  recentTitle: "Recent transactions",
  recentEmpty: "No transactions yet.",
  recentLoading: "Loading recent transactions",
  signOut: "Sign out",
  signingOut: "Signing out…",
  loading: "Loading your profile",
  retry: "Try again",
};

// Only what exists (PROJECT_SPEC.md): no cards, bills or menus yet.
export const memberNavContent = {
  label: "Main",
  homeLabel: "Stallion Crest home",
  items: {
    home: { label: "Home", href: ROUTES.DASHBOARD },
    accounts: { label: "Accounts", href: ROUTES.ACCOUNTS },
    moveMoney: { label: "Move money", href: ROUTES.MOVE_MONEY },
    security: { label: "Security", href: ROUTES.SECURITY },
  },
};
