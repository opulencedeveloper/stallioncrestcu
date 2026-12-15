export const authBrandContent = {
  promise: "Simulated money, real banking flows.",
  points: [
    "Simulated money, real banking flows",
    "Database-backed sessions with rotating tokens",
    "Built as a portfolio demo",
  ],
};

export const demoFieldHelp = "Demo data only, do not enter real information.";

export const signUpContent = {
  title: "Open a demo membership",
  subtitle: "Use fake details only. You'll get a Demo ID instead of a Social Security number.",
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  emailHelp: "Used to sign in. Nothing is sent to it: your code appears in the demo inbox.",
  password: "Password",
  passwordHelp: "At least 12 characters. A passphrase works well.",
  dateOfBirth: "Date of birth",
  dateOfBirthHelp: "Demo data only. Format YYYY-MM-DD; you must be at least 18.",
  phone: "Phone",
  phoneHelp: "A fictional number from 555-0100 to 555-0199, e.g. 212-555-0142.",
  addressLine1: "Street address",
  city: "City",
  state: "State",
  zip: "ZIP code",
  acceptTerms: "I understand this is a demo, every detail I enter is fake, and no real money is involved.",
  submit: "Continue",
  haveAccount: "Already a member?",
  signIn: "Sign in",
  sectionDetails: "Your details (demo data)",
  sectionContact: "Contact (demo data)",
  sectionPassword: "Password",
  showPassword: "Show password",
  hidePassword: "Hide password",
};

export const verifyEmailContent = {
  title: "Verify your email",
  subtitle: (email: string) => `We put a 6-digit code for ${email} in the demo inbox.`,
  subtitleNoEmail: "Enter your email and the 6-digit code from the demo inbox.",
  openInbox: "Open the demo inbox",
  email: "Email",
  code: "6-digit code",
  codeHelp: "The code expires in 10 minutes.",
  submit: "Verify and continue",
  resend: "Send a new code",
  resendIn: (seconds: number) => `Send a new code in ${seconds} s`,
  resent: "If an application is waiting for this email, a new code is in the demo inbox.",
  backToSignIn: "Back to sign in",
};

export const signInContent = {
  title: "Sign in",
  subtitle: "Welcome back to Stallion Crest (demo).",
  email: "Email",
  password: "Password",
  submit: "Sign in",
  newHere: "New to Stallion Crest?",
  openAccount: "Open a demo account",
  forgot: "Forgot your password?",
  resetDone: "Your password was changed. Sign in with the new one.",
};

export const forgotPasswordContent = {
  title: "Reset your password",
  subtitle: "Enter your email and we'll send a 6-digit code.",
  email: "Email",
  submit: "Send a code",
  resendIn: (seconds: number) => `Send a new code in ${seconds} s`,
  // Word for word the API's answer, the same for every email (D26).
  sent: "If this email belongs to a member, we sent a code. In this demo, the code appears in the demo inbox only in a browser that has signed in to that account before.",
  enterCode: "Enter the code",
  openInbox: "Open the demo inbox",
  backToSignIn: "Back to sign in",
};

export const resetPasswordContent = {
  title: "Choose a new password",
  subtitle: (email: string) => `Enter the 6-digit code for ${email} and a new password.`,
  subtitleNoEmail: "Enter your email, the 6-digit code and a new password.",
  email: "Email",
  code: "6-digit code",
  codeHelp: "The code expires in 15 minutes.",
  password: "New password",
  passwordHelp: "At least 12 characters. A passphrase works well.",
  note: "Every device is signed out. If two-factor sign-in is on, it stays on.",
  submit: "Change password",
  newCode: "Get a new code",
  openInbox: "Open the demo inbox",
  backToSignIn: "Back to sign in",
};

export const mfaContent = {
  title: "Enter your code",
  subtitle: "Open your authenticator app and enter the 6-digit code for Stallion Crest (demo).",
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
