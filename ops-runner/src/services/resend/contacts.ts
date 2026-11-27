// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import type { ResendDeps } from "./types";
import { callResend } from "./callResend";
import { isResendAlreadyExists } from "./errors";
import { addToSegments } from "./segments";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface UpsertContactInput {
  email: string;
  firstName?: string;
  lastName?: string;
  /** The full enriched property map (string | number). Written identically on
   *  create and update — first_campaign_supported is DB-derived and stable. */
  properties: Record<string, string | number>;
  segmentIds: string[];
}

/**
 * Optimistic one-call create: properties AND segments in a single raw POST (the
 * typed `contacts.create` strips `segments`). On "already exists", fall back to
 * update (no segments param) + per-segment adds.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export async function upsertContact(deps: ResendDeps, input: UpsertContactInput): Promise<void> {
  const { resend } = deps;
  const { error } = await callResend(() =>
    resend.post("/contacts", {
      email: input.email,
      first_name: input.firstName,
      last_name: input.lastName,
      unsubscribed: false,
      properties: input.properties,
      segments: input.segmentIds.map((id) => ({ id })),
    })
  );
  if (!error) return;

  if (isResendAlreadyExists(error)) {
    await callResend(() =>
      resend.contacts.update({
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        properties: input.properties,
      })
    );
    await addToSegments(input.email, input.segmentIds, deps);
    return;
  }
  throw new Error(`[resend] contact create failed: ${(error as { message?: string }).message}`);
}
