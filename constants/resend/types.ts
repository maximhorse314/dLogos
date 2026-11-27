// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface SupporterPayload {
  email: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  userId?: string | null;
  /** ISO timestamp of when the action happened */
  occurredAt: string;
  guest?: { slug: string; name: string };
  podcast?: { slug: string; name: string };
}
