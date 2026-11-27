// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { Resend } from "resend";
import { config } from "../../config";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export function getResendClient(): Resend {
  if (!config.resendApiKey) throw new Error("RESEND_API_KEY is not set");
  return new Resend(config.resendApiKey);
}

/**
 * The gate now lives in the worker env (DEBUG_RESEND_SYNC), not Vercel.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export function isResendSyncEnabled(): boolean {
  return config.debugResendSync;
}
