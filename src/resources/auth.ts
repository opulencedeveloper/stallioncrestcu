import { maskEmail } from "@/utils/email";
import { BRAND } from "@/constants/brand";

export const authBrandContent = {
  promise: "Banking that counts every cent.",
  points: ["Checking, savings and share certificates", "Two-factor sign-in", "An alert for every new device"],
  note: "Every balance is worked out from the ledger, entry by entry.",
};

export const signUpContent = {
  title: "Open a membership",
  subtitle: "It takes a few minutes. Have your Social Security number ready, and an email address where you can receive your code.",
  stepOf: (step: number, total: number) => `Step ${step} of ${total}`,
  steps: ["About you", "Contact", "Work and membership", "Password", "Review and agree"],
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  emailHelp: "Used to sign in. We send your 6-digit code to it.",
  password: "Password",
  passwordHelp: "At least 12 characters. A passphrase works well.",
  dateOfBirth: "Date of birth",
  dateOfBirthHelp: "Format YYYY-MM-DD; you must be at least 18.",
  phone: "Phone",
  phoneHelp: "Use a 555 number from 555-0100 to 555-0199. For example, 212-555-0142.",
  addressLine1: "Address line 1",
  addressLine2: "Address line 2 (optional)",
  addressLine2Help: "Apartment or suite",
  city: "City",
  state: "State",
  zip: "ZIP code",
  next: "Continue",
  back: "Back",
  submit: "Open my membership",
  submitting: "Sending your application…",
  edit: "Edit",
  editStep: (step: string) => `Edit ${step.toLowerCase()}`,
  name: "Name",
  address: "Address",
  passwordSet: "Set",
  haveAccount: "Already a member?",
  signIn: "Sign in",
  showPassword: "Show password",
  hidePassword: "Hide password",
};

export const verifyEmailContent = {
  title: "Verify your email",
  subtitle: (email: string) => `We sent a code to ${maskEmail(email)}. It can take a minute to arrive.`,
  subtitleNoEmail: "Enter your email and the 6-digit code we sent to it.",
  // The same for a new address and one that already has a membership.
  subtitleNotSent: (email: string) => `Your code goes to ${maskEmail(email)}.`,
  notSent: "We couldn't send the email with your code. Send it again.",
  sendAgain: "Send it again",
  email: "Email",
  code: "6-digit code",
  codeHelp: "The code expires in 10 minutes.",
  submit: "Verify and continue",
  resend: "Send a new code",
  resendIn: (seconds: number) => `Send a new code in ${seconds} s`,
  resent: "If an application is waiting for this email, we sent it a new code.",
  backToSignIn: "Back to sign in",
  // The same for every cause (D96).
  notOpened: "We can't open your membership online with these details.",
  startAgain: "Start again",
};

export const signInContent = {
  title: "Sign in",
  subtitle: `Welcome back to ${BRAND.NAME}.`,
  email: "Email",
  password: "Password",
  submit: "Sign in",
  newHere: `New to ${BRAND.NAME}?`,
  openAccount: "Open an account",
  forgot: "Forgot your password?",
  resetDone: "Your password was changed. Sign in with the new one.",
};

export const forgotPasswordContent = {
  title: "Reset your password",
  subtitle: "Enter your email and we'll send a 6-digit code.",
  email: "Email",
  submit: "Send a code",
  resendIn: (seconds: number) => `Send a new code in ${seconds} s`,
  // Word for word the API's answer, the same for every address (D48).
  sent: "If this email belongs to a member, we sent it a 6-digit code.",
  enterCode: "Enter the code",
  backToSignIn: "Back to sign in",
};

export const resetPasswordContent = {
  title: "Choose a new password",
  subtitle: (email: string) => `Enter the 6-digit code for ${maskEmail(email)} and a new password.`,
  subtitleNoEmail: "Enter your email, the 6-digit code and a new password.",
  email: "Email",
  code: "6-digit code",
  codeHelp: "The code expires in 15 minutes.",
  password: "New password",
  passwordHelp: "At least 12 characters. A passphrase works well.",
  note: "Every device is signed out. If two-factor sign-in is on, it stays on.",
  submit: "Change password",
  newCode: "Get a new code",
  backToSignIn: "Back to sign in",
};

export const mfaContent = {
  title: "Enter your code",
  subtitle: `Open your authenticator app and enter the 6-digit code for ${BRAND.NAME}.`,
  recoveryTitle: "Use a recovery code",
  recoverySubtitle: "Enter one of the recovery codes you saved. Each one works once.",
  code: "6-digit code",
  codeError: "Enter all 6 digits",
  digit: (n: number, total: number) => `Digit ${n} of ${total}`,
  recoveryCode: "Recovery code",
  recoveryCodeHelp: "10 letters and numbers, like ABCDE-FGH23.",
  recoveryCodeError: "Enter a recovery code",
  submit: "Verify",
  useRecovery: "Use a recovery code",
  useApp: "Use a code from your app",
  signInAgain: "Sign in again",
};

export const mfaSetupContent = {
  steps: "Scan the QR code with an authenticator app, or type the setup key into it. Then enter the 6-digit code the app shows.",
  qrAlt: "QR code for your authenticator app. The setup key below is the same.",
  key: "Setup key",
  keyHelp: "Time-based, 6 digits, every 30 seconds.",
  expires: (minutes: number) => `This setup expires in ${minutes} minutes. Nothing changes until you enter a code.`,
  code: "6-digit code from your app",
  confirm: "Turn on",
  cancel: "Cancel",
  recoveryTitle: "Save your recovery codes",
  recoveryIntro: "Each code signs you in once if you lose your authenticator app. This is the only time they are shown.",
  recoveryListLabel: "Recovery codes",
  copy: "Copy codes",
  copied: "Copied. Keep them somewhere safe.",
  copyFailed: "Copying didn't work. Select the codes and copy them, or write them down.",
};
