import { AuthRealm, StaffRole } from "@/utils/enum";

// Mirrors IMfaStatusDto in src/lib/server/mfa/interface.ts.
export interface MfaStatus {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
}

// Mirrors IMfaSetupDto. Held in component state only while the setup is
// open: never in Redux or browser storage (SEC-011).
export interface MfaSetup {
  key: string;
  qrCodeDataUrl: string;
  expiresInSeconds: number;
}

// Mirrors ISessionDto in src/lib/server/session/interface.ts.
export interface ActiveSession {
  id: string;
  label: string;
  ipPrefix: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

// Mirrors INotificationDto in src/lib/server/notification/interface.ts.
export interface SecurityAlert {
  id: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

// Mirrors IStaffProfileDto in src/lib/server/staff/interface.ts.
export interface StaffProfile {
  name: string;
  role: StaffRole;
  reviewsCheckDeposits: boolean;
  // What the role may use (design.md §7, Phase 6A): the menu and the home
  // cards show these only.
  tools: StaffTools;
}

// Mirrors IStaffToolsDto.
export interface StaffTools {
  members: boolean;
  checkDeposits: boolean;
  holds: boolean;
  lock: boolean;
  revokeSessions: boolean;
  // Phase 6B.
  reversals: boolean;
  approveReversals: boolean;
  disputes: boolean;
  audit: boolean;
  // Phase 7C (D110).
  cash: boolean;
  approveCash: boolean;
  // Owner, 2026-12-25: past activity.
  pastActivity: boolean;
  // Owner, 2026-12-26: delete a member.
  deleteMember: boolean;
}

export interface RealmProps {
  realm: AuthRealm;
}

export interface CodeInputProps {
  id: string;
  label: string;
  // Always AUTH_RULES.CODE_LENGTH entries, each "" or one digit.
  digits: string[];
  onChange: (digits: string[]) => void;
  error?: string | null;
  autoFocus?: boolean;
}

export interface MfaSetupPanelProps {
  setup: MfaSetup;
  confirmUrl: string;
  onConfirmed: (recoveryCodes: string[]) => void;
  onCancel?: () => void;
  // The setup or its token ran out.
  onExpired?: () => void;
}

export interface RecoveryCodesProps {
  codes: string[];
  doneLabel: string;
  onDone: () => void;
}

export interface TwoFactorSettingsProps {
  // Two-factor was turned on or off, or the recovery codes replaced.
  onChanged: () => void;
}

export interface SecurityAlertsProps {
  // Goes up with every change that may have caused an alert.
  changes: number;
}

export interface SectionProps {
  id: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
}
