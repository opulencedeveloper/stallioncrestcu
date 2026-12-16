import config from "../config";
import { EmailTransport } from "./enum";

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

// What is wrong with the email settings, naming the setting and never its
// value; null when they are fine. Checked when the server starts, which it
// then refuses (D48), and again before an email is printed or sent.
export function emailSettingsProblem(): string | null {
  const { transport, from, apiKey } = config.email;
  if (transport === null) return 'EMAIL_TRANSPORT must be "terminal" or "resend"';
  if (transport === EmailTransport.Resend) {
    if (!from) return "MAIL_FROM is missing, and EMAIL_TRANSPORT is resend";
    if (!apiKey) return "RESEND_API_KEY is missing, and EMAIL_TRANSPORT is resend";
    return null;
  }
  // NODE_ENV says nothing here: the production build also runs on the laptop.
  const [host] = config.email.hostingVariables;
  if (host) return `EMAIL_TRANSPORT must be resend on a host (${host} is set): codes would be printed in its logs`;
  if (!isLoopback()) return "EMAIL_TRANSPORT must be resend when APP_URL isn't localhost: codes would be printed in the server's logs";
  return null;
}

function isLoopback() {
  try {
    return LOOPBACK.test(new URL(config.app.url).hostname);
  } catch {
    return false;
  }
}
