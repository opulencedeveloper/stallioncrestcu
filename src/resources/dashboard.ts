import { ROUTES } from "@/constants/routes";
import { BRAND } from "@/constants/brand";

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

// Only what exists (PROJECT_SPEC.md). Cards from Phase 5A (owner,
// 2026-12-19: the fifth item, no overflow menu).
export const memberNavContent = {
  label: "Main",
  homeLabel: `${BRAND.NAME} home`,
  items: {
    home: { label: "Home", href: ROUTES.DASHBOARD },
    accounts: { label: "Accounts", href: ROUTES.ACCOUNTS },
    moveMoney: { label: "Move money", href: ROUTES.MOVE_MONEY },
    cards: { label: "Cards", href: ROUTES.CARDS },
    security: { label: "Security", href: ROUTES.SECURITY },
  },
};
