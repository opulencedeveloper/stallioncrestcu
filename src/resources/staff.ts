import { StaffRole } from "@/utils/enum";
import { BRAND } from "@/constants/brand";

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
  homeLabel: `${BRAND.NAME} staff home`,
  chip: "STAFF",
  greeting: (name: string) => `Welcome, ${name}`,
  role: "Role",
  loading: "Loading your staff profile",
  toolsTitle: "Staff tools",
  toolsNote: "What your role can use. The same tools are in the menu above.",
  membersTool: "Members",
  membersToolText: "Find a member by Member number, email or last name, and see their accounts, holds and sign-in.",
  membersToolHolds: "Place and release holds from a member's page.",
  membersToolLock: "Lock or unlock a member's sign-in, or sign them out of all devices.",
  depositsTool: "Check deposits",
  depositsToolText: "Review the check deposits waiting for a decision.",
  reversalsTool: "Reversals",
  reversalsToolMine: "Your requests to reverse a posted transaction. Start one from a transaction in a member's history.",
  reversalsToolQueue: "Approve or reject the reversals waiting for a second approver, and see every request.",
  cashTool: "Cash",
  cashToolMine: "Deposit and withdraw cash for members, and see today's totals.",
  cashToolQueue: "Approve cash requests and see today's totals.",
  disputesTool: "Disputes",
  disputesToolText: "Look into the disputes members have opened, post provisional credit and resolve them.",
  auditTool: "Audit log",
  auditToolOwn: "See your own actions in the audit log.",
  auditToolAll: "See who did what, when and from where.",
  open: (tool: string) => `Open ${tool}`,
  navLabel: "Staff console",
  tryAgain: "Try again",
  noPermission: "Your role doesn't allow this.",
  backHome: "Back to the staff console",
  signOut: "Sign out",
  signingOut: "Signing out…",
};

// A role in words, everywhere users read one (Phase 7A, owner 2026-12-20):
// compliance_admin is "Manager". Label only: the stored value stays.
const staffRoleLabels: Record<StaffRole, string> = {
  [StaffRole.Teller]: "Teller",
  [StaffRole.Support]: "Support",
  [StaffRole.ComplianceAdmin]: "Manager",
};

export const staffRoleLabel = (role: StaffRole) => staffRoleLabels[role];

// A role from an answer that may hold a value this client doesn't know.
export const staffRoleWords = (role: string | null) => (role && role in staffRoleLabels ? staffRoleLabels[role as StaffRole] : role);
