import { StaffRole } from "@/utils/enum";

export const staffSignInContent = {
  chip: "STAFF",
  title: "Staff sign-in",
  subtitle: "For the demo's staff accounts only.",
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
  toolsNote: "Member lookup, holds, check deposits and the other staff tools arrive in later phases of this demo.",
  tryAgain: "Try again",
  signOut: "Sign out",
  signingOut: "Signing out…",
};

export const staffRoleLabels: Record<StaffRole, string> = {
  [StaffRole.Teller]: "Teller",
  [StaffRole.Support]: "Support",
  [StaffRole.ComplianceAdmin]: "Compliance admin",
};
