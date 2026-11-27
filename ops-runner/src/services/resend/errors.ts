// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
/**
 * Resend signals "already exists" as HTTP 409, with varying messages. Match on the
 * status code first, falling back to the message for shapes that omit it (test fakes).
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export function isResendAlreadyExists(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { statusCode?: number; message?: string | null };
  if (e.statusCode === 409) return true;
  return /already (exists|a )/i.test(e.message ?? "");
}
