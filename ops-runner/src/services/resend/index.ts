// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { EVENT_REGISTRY, DYNAMIC_SEGMENTS } from "@/constants/resend";
import type { SupporterPayload, SegmentDescriptor } from "@/constants/resend";
import type { ResendDeps } from "./types";
import { ensureSegments } from "./segments";
import { upsertContact } from "./contacts";
import { emitEvent } from "./events";
import { buildSupporterResendContactProperties } from "./enrich";

export { getResendClient, isResendSyncEnabled } from "./client";
export type { ResendDeps } from "./types";

/**
 * The single worker-side surface. Gated by deps.enabled (DEBUG_RESEND_SYNC); looks up
 * the registry entry, ensures segments, calls the universal enricher, writes the contact,
 * emits the event. Best-effort, never throws.
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export async function recordSupporterEvent(
  eventKey: string,
  payload: SupporterPayload,
  deps: ResendDeps
): Promise<void> {
  if (!deps.enabled) return;
  try {
    const entry = EVENT_REGISTRY[eventKey];
    if (!entry) {
      console.error(`[resend] unknown event key: ${eventKey}`);
      return;
    }

    // 1. Segments — cache-first; create only what's missing → ids.
    const descriptors = [
      ...entry.globalSegments,
      ...entry.dynamicSegments
        .map((kind) => DYNAMIC_SEGMENTS[kind](payload))
        .filter((d): d is SegmentDescriptor => d !== null),
    ];
    const segmentIds = await ensureSegments(descriptors, deps);

    // 2. Universal enrichment → one contact write (properties + segments).
    const profile = await buildSupporterResendContactProperties(
      { email: payload.email, profileId: payload.userId ?? null },
      deps
    );
    await upsertContact(deps, {
      email: payload.email,
      firstName: profile.firstName ?? payload.firstName,
      lastName: profile.lastName ?? payload.lastName,
      properties: profile.properties,
      segmentIds,
    });

    // 3. Emit.
    await emitEvent(deps, entry.resendEvent, payload.email, {
      guest: payload.guest?.slug,
      podcast: payload.podcast?.slug,
    });
  } catch (err) {
    console.error("[resend] recordSupporterEvent failed", err);
  }
}
