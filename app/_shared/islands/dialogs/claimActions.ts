"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { postInquiry, recordInquiry, type InquiryKind } from "@/services/feedback";
import { countPodcastActivity, type PodcastActivity } from "@/services/discovery";
import { AppError } from "@/lib/errors";
import { requestSender } from "@/app/_shared/lib/inquiries";

/**
 * THE CLAIM DIALOG'S ACTIONS (/for-hosts' search and the podcast page's claim banner): the show's
 * fan activity when the dialog opens, and the host's email inquiry. Each calls its service in
 * process and returns the standard envelope.
 */

const ACTIVITY_DOWN = "The show's activity isn't available right now.";

/** Votes, guests, topics and questions on the show (`services/discovery` `countPodcastActivity`; the dialog shows the non-zero ones). */
export async function loadClaimActivity(podcastId: unknown): Promise<Envelope<PodcastActivity>> {
  try {
    const { input } = await guard(podcastId, {
      schema: z.string().uuid(),
      limit: { key: "claim-activity", max: 30 },
      messages: { invalid_input: "That show couldn't be found." },
    });
    const { data: activity } = await callService(countPodcastActivity, [input], (r) => (r.ok ? { data: r.data.get(input) ?? null } : { message: ACTIVITY_DOWN }));
    if (!activity) throw Object.assign(new AppError("not_found", { details: { podcastId: input } }), { userMessage: "That show couldn't be found." });
    return ok({ data: activity });
  } catch (error) {
    return toEnvelope(error);
  }
}

const ClaimInput = z.object({
  podcastName: z.string().trim().min(1).max(300),
  podcastSlug: z.string().trim().max(300),
  email: z.string().trim().email().max(254),
  surface: z.enum(["claim_modal", "podcast_page_banner"]),
});

/**
 * A host asks to claim their show by email: a `feedbacks` row (`recordInquiry`), then, off the
 * response path, the team's Slack message and the `podcasters.claimSubmitted` capture.
 */
export async function sendClaimInquiry(raw: unknown): Promise<Envelope<{ kind: InquiryKind }>> {
  try {
    const guarded = await guard(raw, {
      schema: ClaimInput,
      limit: { key: "/api/v2/feedbacks", max: 5 },
      messages: { invalid_input: "Please enter a valid email address." },
    });
    const { podcastName, podcastSlug, email, surface } = guarded.input;
    const comment = `Podcast claim inquiry for "${podcastName}" (/podcasts/${podcastSlug}). Contact email: ${email}`;
    const from = await requestSender(guarded);
    const reply = await callService(recordInquiry, { kind: "podcast_claim" as const, comment, from }, (r) => {
      if (!r.ok) return { message: "We couldn't send that. Please try again." };
      after(() => postInquiry("podcast_claim", comment, from));
      after(() => captureServerEvent(ANALYTICS_EVENTS.podcasters.claimSubmitted, { podcast_name: podcastName, podcast_slug: podcastSlug, method: "email", surface }));
      return { data: { kind: r.data.kind }, message: "We will be in touch." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
