import { EMAIL_NOT_SENT_KEY, PENDING_EMAIL_KEY } from "@/constants/auth";

// "jordan@example.com" → "j•••@example.com": enough to know which mailbox
// to look in, without the whole address on the screen (D48).
export function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  return at < 1 ? "your email" : `${email.slice(0, 1)}•••${email.slice(at)}`;
}

// For the verification page, in this tab only: which address is waiting for
// a code, and whether the server said that it couldn't send the email.
export function rememberPendingEmail(email: string, { isEmailSent }: { isEmailSent?: boolean }) {
  sessionStorage.setItem(PENDING_EMAIL_KEY, email);
  if (isEmailSent === false) sessionStorage.setItem(EMAIL_NOT_SENT_KEY, "1");
  else sessionStorage.removeItem(EMAIL_NOT_SENT_KEY);
}
