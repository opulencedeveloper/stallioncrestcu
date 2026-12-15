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
  forgotLater: "Password reset arrives in the next phase.",
};
