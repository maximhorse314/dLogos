import { log } from "../log";

export interface EmailMessage {
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

/**
 * Provider-agnostic stub. Logs and no-ops until a provider (Resend/SES/etc.)
 * is wired. Swap the body for the real provider call when an email job is built.
 */
export async function send(msg: EmailMessage): Promise<void> {
  log.warn("email send stubbed (no provider configured)", { to: msg.to, subject: msg.subject });
}
