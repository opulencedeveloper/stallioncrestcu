// Mirrors MessageResponse in src/lib/server/utils/enum.ts.
export enum MessageResponse {
  Error = "error",
  Success = "success",
  VerifyEmail = "verify_email",
}

export enum AuthMode {
  SignIn = "sign-in",
  SignUp = "sign-up",
  VerifyEmail = "verify-email",
}

// Mirrors CookieName.Csrf in src/lib/server/utils/enum.ts (the only cookie
// the client reads).
export enum ClientCookie {
  Csrf = "sc_csrf",
}
