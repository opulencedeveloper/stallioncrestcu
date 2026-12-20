import { StaffRole } from "@/utils/enum";

export const staffSignInContent = {
  chip: "STAFF",
  title: "Staff sign-in",
  subtitle: "For staff accounts only.",
  email: "Work email",
  password: "Password",
  submit: "Sign in",
};

export const staffSetupContent = {
  title: "Set up two-factor sign-in",
  subtitle: "Staff accounts can't be used without it. You do this once.",
  start: "Show the QR code",
  finish: "Continue to staff home",
  signInAgain: "Sign in again",
};

export const staffHomeContent = {
  homeLabel: "Stallion Crest staff home",
  chip: "STAFF",
  greeting: (name: string) => `Welcome, ${name}`,
  role: "Role",
  loading: "Loading your staff profile",
  toolsTitle: "Staff tools",
  toolsNote: "Check deposits are in the menu above for staff who review them. Member lookup, holds and the other staff tools come later.",
  navLabel: "Staff console",
  tryAgain: "Try again",
  noPermission: "Your role doesn't allow this page.",
  backHome: "Back to the staff console",
  signOut: "Sign out",
  signingOut: "Signing out…",
};

export const staffRoleLabels: Record<StaffRole, string> = {
  [StaffRole.Teller]: "Teller",
  [StaffRole.Support]: "Support",
  [StaffRole.ComplianceAdmin]: "Compliance admin",
};
