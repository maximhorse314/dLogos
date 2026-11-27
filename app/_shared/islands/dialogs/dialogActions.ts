"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { SubmitPodcastEmbeddedMediaSchema } from "@/schemas/podcast";
import { submitEmbeddedMedia } from "@/services/media";
import { listPodcastActivity, listSiteActivity } from "@/services/discovery";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { toGlobalActivity } from "@/lib/activity/rows";
import type { GlobalActivity } from "@/lib/activity/types";
import { listPublicPledgeActivity, type PublicPledgeActivityRow } from "@/services/pledges";
import { isHidden, loadHiddenNominations } from "@/app/_shared/lib/hiddenNominations";

/** The shared dialogs' Server Actions (the podcast and nomination pages mount both dialogs). */

const FeedInput = z.object({
  cursor: z.string().max(200).nullable().default(null),
  limit: z.number().int().min(1).max(100).default(30),
  type: z.enum(["vote", "topic", "question"]).optional(),
  // Not a uuid: the global stream, as the activity route degraded.
  podcastId: z.string().optional().transform((id) => (id && z.string().uuid().safeParse(id).success ? id : undefined)),
});

export interface ActivityFeedPage {
  activities: GlobalActivity[];
  has_more: boolean;
  next_cursor: string | null;
}

/** A publishable pledge (`services/pledges` `listPublicPledgeActivity`) as the dialog draws it. */
function pledgeRow(p: PublicPledgeActivityRow): GlobalActivity {
  const handle = p.nominee_x_handle ? p.nominee_x_handle.replace(/^@/, "").toLowerCase() : null;
  return {
    id: `pledge-${p.pledge_id}`,
    type: "pledge",
    actor: { name: p.display_name || "A backer", image_url: p.avatar_url, x_handle: null },
    target: p.nominee_name,
    target_handle: handle,
    podcast_name: p.podcast_name,
    podcast_slug: p.podcast_slug,
    detail: null,
    created_at: String(p.created_at),
    pledge_amount_cents: p.total_amount_cents,
  };
}

/**
 * "View all activity": one page of the feed, newest first (`services/discovery`: the site's feed,
 * or one show's with `podcastId`; nothing on a hidden nomination). The "All" tab, the site's or a
 * show's, also shows the publishable pledges that fall inside the page (`services/pledges`; a
 * failed pledge read is none, as the lines are an addition; a hidden pair's left out).
 */
export async function loadActivityFeed(raw: unknown): Promise<Envelope<ActivityFeedPage>> {
  try {
    const { input } = await guard(raw, {
      schema: FeedInput,
      limit: { key: "/api/v2/activity", max: 60 },
      messages: { invalid_input: "We couldn't load the activity." },
    });
    const { cursor, limit, type, podcastId } = input;
    const types = type ? [type] : undefined;
    // The "All" tab, the site's or one show's, carries the publishable pledges inside the page.
    const withPledges = !type;
    const [reply, pledges, hidden] = await Promise.all([
      podcastId
        ? callService(listPodcastActivity, { podcastId, types: types ?? ["vote", "topic", "question"], cursor, limit })
        : callService(listSiteActivity, { types, cursor, limit }),
      withPledges
        ? callService(listPublicPledgeActivity, { limit: 50, podcastId }).then(
            (r) => r.data,
            (): PublicPledgeActivityRow[] => [],
          )
        : Promise.resolve([]),
      withPledges ? loadHiddenNominations() : Promise.resolve([]),
    ]);
    const page = reply.data;
    const rows = page.rows.map(toGlobalActivity);
    // The pledges newer than this page's last row and older than the page before it.
    const upper = cursor ? Date.parse(cursor.slice(0, cursor.lastIndexOf("|"))) : Infinity;
    const lower = page.nextCursor && rows.length ? Date.parse(rows[rows.length - 1].created_at) : -Infinity;
    // The pledge read is not filtered in SQL: a hidden pair's pledge is taken out here.
    const inPage = pledges
      .filter((p) => !isHidden(hidden, { slug: p.podcast_slug ?? undefined }, p.nominee_profile_id))
      .map(pledgeRow)
      .filter((p) => {
        const t = Date.parse(p.created_at);
        return t < upper && t >= lower;
      });
    const activities = [...rows, ...inPage].sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
    return ok({ data: { activities, has_more: page.nextCursor !== null, next_cursor: page.nextCursor } });
  } catch (error) {
    return toEnvelope(error);
  }
}

const HIGHLIGHT_FAILED = "Failed to submit highlight. Please try again.";

/**
 * "Submit a Highlight" (`services/media` `submitEmbeddedMedia`). No sign-in required; a signed-in
 * fan is its creator, from the identity cookie. Captured on the server once it is stored.
 */
export async function submitHighlight(raw: unknown): Promise<Envelope<{ id: string }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: SubmitPodcastEmbeddedMediaSchema,
      limit: { key: "/api/v2/embedded-media/submit", max: 5 },
      messages: { invalid_input: "Please enter a valid link." },
    });
    const reply = await callService(
      submitEmbeddedMedia,
      {
        podcastId: input.podcast_id,
        speaker: input.speaker ?? null,
        url: input.asset_url,
        description: input.description?.trim() || null,
        assetType: input.asset_type,
        showOnPodcast: input.show_on_podcast,
        showOnSpeaker: input.show_on_speaker,
        showOnNomination: input.show_on_nomination,
        creatorId: viewer?.profile_id ?? null,
      },
      (r) => {
        if (!r.ok) return { message: r.error.code === "media_duplicate" ? "This link has already been added here." : HIGHLIGHT_FAILED };
        after(() =>
          captureServerEvent(ANALYTICS_EVENTS.podcasts.momentSubmitted, {
            podcast_id: input.podcast_id,
            has_message: !!input.description?.trim(),
            surface: input.show_on_nomination ? "nomination_page" : input.show_on_speaker ? "speaker_page" : "podcast_page",
            source: "submit_highlight",
          }),
        );
        return { message: "Your highlight has been added successfully." };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
