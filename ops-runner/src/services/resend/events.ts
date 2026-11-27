// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import type { ResendDeps } from "./types";
import { callResend } from "./callResend";

/**
 * Emit a custom event. resend@6.5.2 has no typed `events` member; use generic POST.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export async function emitEvent(
  deps: ResendDeps,
  event: string,
  email: string,
  payload: Record<string, unknown>
): Promise<void> {
  await callResend(() => deps.resend.post("/events/send", { event, email, payload }));
}
