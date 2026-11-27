"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { hubEmbeddedMedia } from "@/services/admin";
import type { EmbeddedMediaRow } from "@/services/media";
import { HUB_MESSAGES } from "./guard";

/**
 * THE ADMIN HUB'S EMBEDDED MEDIA READ (Manage: "What People Are Saying", Community Highlights, Deep
 * Dive links): a page's list in display order, every status when the review rewrites the whole list.
 * A dLogos admin, or the manager of the page's podcast.
 */

const Input = z.object({
  surface: z.enum(["podcast", "speaker", "nomination"]),
  podcastId: z.string().uuid().nullable(),
  nomineeProfileId: z.string().uuid().nullable(),
  assetTypes: z.array(z.enum(["media", "link"])).min(1).max(2),
  /** Every status (curated lists the review rewrites), or approved only (what the page shows). */
  allStatuses: z.boolean().default(false),
});
const ROUTE = "/api/v2/embedded-media";
const FAILED = "Couldn't load the media. Try again.";

export async function hubEmbeddedMediaAction(rawToken: unknown, filter: unknown): Promise<Envelope<EmbeddedMediaRow[]>> {
  try {
    const { input, admin } = await guard(filter, { schema: Input, auth: "hub", token: rawToken, limit: { key: ROUTE, max: 60 }, messages: { ...HUB_MESSAGES, invalid_input: FAILED } });
    const { allStatuses, ...subject } = input;
    const query = { ...subject, statuses: allStatuses ? (["pending", "approved", "rejected"] as const).slice() : undefined, limit: 200, actor: admin! };
    const reply = await callService(hubEmbeddedMedia, query, (r): { data?: EmbeddedMediaRow[]; message?: string } =>
      r.ok
        ? { data: r.data.rows.map(({ id, assetUrl, description, assetType, status, showOnPodcast, showOnSpeaker, showOnNomination, order, createdAt }) => ({ id, assetUrl, description, assetType, status, showOnPodcast, showOnSpeaker, showOnNomination, order, createdAt })) }
        : r.error.code === "forbidden"
          ? { message: HUB_MESSAGES.forbidden }
          : { message: FAILED },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
