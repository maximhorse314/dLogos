"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { recordRally } from "@/services/catalysts";
import { findPublicInviter, type PublicInviter } from "@/services/votes";
import { recordPageView as recordNominationPageView } from "@/services/nominations";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";

/**
 * The nomination page's Server Actions, each `guard` → `callService` → effects over its service
 * (`services/catalysts`, `services/votes`, `services/nominations`), returning the standard envelope.
 * Each keeps its retired route's rate limit, keyed on the real client IP and the route's path. The
 * page's `data-action` clicks are routed in the browser (`./pageActions.ts`): the topic upvote and
 * the star run the shared actions, the rally runs `rallyCatalyst` here.
 *
 * Voting, pledging and boosting are NOT here: they go through the nominate flow.
 */

const RallyInput = z.object({ podcastId: z.string().uuid(), catalystId: z.string().uuid(), dedupeKey: z.string().min(8).max(128) });

/** A rally behind a Key Catalyst (`services/catalysts` `recordRally`), anonymous, one per browser. */
export async function rallyCatalyst(raw: { podcastId?: string; catalystId?: string; browserId?: string }): Promise<Envelope<{ rallied: true }>> {
  try {
    const { input } = await guard(
      // No browser id (storage blocked): a fresh key counts the rally, rather than every such fan
      // sharing one key where only the first ever counted.
      { podcastId: raw?.podcastId, catalystId: raw?.catalystId, dedupeKey: raw?.browserId || crypto.randomUUID() },
      { schema: RallyInput, limit: { key: "/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[catalystId]/rally", max: 30 }, messages: { invalid_input: "Couldn't record your rally." } },
    );
    const reply = await callService(recordRally, input, (r) => {
      if (!r.ok) return { message: "Couldn't record your rally. Please try again." };
      after(() => captureServerEvent(ANALYTICS_EVENTS.nominations.catalystRally, { catalyst_id: input.catalystId, podcast_id: input.podcastId }));
      // The rally's own link opens X: no toast.
      return { data: { rallied: true as const } };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const InviterInput = z.object({
  podcastId: z.string().uuid(),
  nomineeProfileId: z.string().uuid(),
  code: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
});

/** "Maya invited you": the public signer behind a shared link's `?ref=` (`services/votes` `findPublicInviter`). */
export async function loadInviter(raw: unknown): Promise<Envelope<{ inviter: PublicInviter | null }>> {
  try {
    const { input } = await guard(raw, {
      schema: InviterInput,
      limit: { key: "/api/v2/podcasts/[id]/nominations/[xHandle]/inviter", max: 60 },
      messages: { invalid_input: "That invite link is not valid." },
    });
    const pair = { podcastId: input.podcastId, nomineeProfileId: input.nomineeProfileId };
    const reply = await callService(findPublicInviter, { pair, code: input.code }, (r) => {
      if (!r.ok) return { message: "Could not load who invited you." };
      return { data: { inviter: r.data }, message: r.data ? "Invited by a supporter." : "No public inviter for this code." };
    });
    return ok(reply as { data: { inviter: PublicInviter | null }; message?: string });
  } catch (error) {
    return toEnvelope(error);
  }
}

const PageViewInput = z.object({ podcastId: z.string().uuid(), nomineeProfileId: z.string().uuid() });

/**
 * One view of this nomination page, sent once per page load by the browser (`PageViewRecorder`), so
 * only visitors that run the page count, as on the retired page. Keeps the retired route's limit
 * and bucket. Not a user action: nothing to show, nothing captured.
 */
export async function recordPageView(raw: unknown): Promise<Envelope<{ count: number }>> {
  try {
    const { input } = await guard(raw, {
      schema: PageViewInput,
      limit: { key: "/api/v2/nomination-page-views", max: 120 },
      messages: { invalid_input: "Couldn't track page view." },
    });
    const reply = await callService(recordNominationPageView, { pair: input }, (r) => (r.ok ? {} : { message: "Couldn't track page view." }));
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
