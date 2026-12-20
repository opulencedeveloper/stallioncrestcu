import config from "../config";
import { NotificationKind } from "./enum";
import { AlertDetails, SecurityAlertKind } from "./interface";

// The Security page's own events (D55).
export const SECURITY_KINDS: NotificationKind[] = [
  NotificationKind.NewDevice,
  NotificationKind.SignInLocked,
  NotificationKind.PasswordChanged,
  NotificationKind.MfaEnabled,
  NotificationKind.MfaDisabled,
  NotificationKind.RecoveryCodeUsed,
  NotificationKind.RecoveryCodesReplaced,
  NotificationKind.SessionReuse,
  // Phase 6A (D71, D73).
  NotificationKind.AccessLocked,
  NotificationKind.AccessUnlocked,
  NotificationKind.SignedOutByStaff,
];

const lockMinutes = config.lockout.lockMs / 60_000;
const from = (d: AlertDetails) => `${d.deviceLabel} (network ${d.ipPrefix})`;
const NOT_YOU = "If this wasn't you, reset your password and sign out your other devices.";

// One text for the in-app alert and its email.
export const ALERT_TEXT: Record<SecurityAlertKind, (d: AlertDetails) => { title: string; body: string }> = {
  [NotificationKind.NewDevice]: (d) => ({
    title: `New sign-in from ${d.deviceLabel}`,
    body: `Your membership was signed in to from a browser we haven't seen before: ${from(d)}. ${NOT_YOU}`,
  }),
  [NotificationKind.SignInLocked]: (d) => ({
    title: `Sign-in locked for ${lockMinutes} minutes`,
    body: `There were ${config.lockout.maxFailures} failed attempts in a short time. The last one came from ${from(d)}. Resetting your password unlocks sign-in at once.`,
  }),
  [NotificationKind.PasswordChanged]: (d) => ({
    title: "Your password was changed",
    body: `It was reset with a code, from ${from(d)}. Every device was signed out. ${NOT_YOU}`,
  }),
  [NotificationKind.MfaEnabled]: (d) => ({
    title: "Two-factor sign-in is on",
    body: `It was turned on from ${from(d)}. Signing in now needs a code from your authenticator app. ${NOT_YOU}`,
  }),
  [NotificationKind.MfaDisabled]: (d) => ({
    title: "Two-factor sign-in is off",
    body: `It was turned off from ${from(d)}. Signing in now needs only your password. ${NOT_YOU}`,
  }),
  [NotificationKind.RecoveryCodeUsed]: (d) => ({
    title: "A recovery code was used",
    body: `It was used from ${from(d)}. You have ${d.recoveryCodesLeft ?? 0} left. ${NOT_YOU}`,
  }),
  [NotificationKind.RecoveryCodesReplaced]: (d) => ({
    title: "New recovery codes were created",
    body: `They were created from ${from(d)}. The old codes no longer work. ${NOT_YOU}`,
  }),
  [NotificationKind.SessionReuse]: (d) => ({
    title: "A session was ended for your security",
    body: `An old copy of its sign-in token was used again, from ${from(d)}. ${NOT_YOU}`,
  }),
};
