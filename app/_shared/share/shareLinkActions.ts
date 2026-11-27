"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { SITE_URL } from "@/lib/seo";
import { parseShareLinkKey, RECORDED_SHARE_PLATFORMS, type ShareLink } from "@/lib/urlAliases/shareLink";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { getShareLinks, recordShare } from "@/services/shareLinks";

/**
 * The share chokepoint's two server calls (`hooks/useShare.ts`): the short link a page is shared
 * with, and the durable record of a guest share. Neither blocks a share: the link falls back to the
 * page URL, and a failed record is never shown.
 */

const LinksInput = z.object({
  /** Cache keys (`shareLinkKey`): `<kind>~<podcast id or slug>~<profile id or slug>`. */
  keys: z
    .array(z.string().trim().toLowerCase())
    .min(1)
    .max(50)
    .refine((keys) => keys.every((k) => parseShareLinkKey(k) !== null)),
});

/**
 * The `/d/<alias>` link of each page, keyed by its cache key (null for none). Public: the answer is
 * a public URL and share buttons render for anonymous visitors. Batched by the browser cache
 * (`lib/urlAliases/shareLinkClient.ts`), so a grid of share buttons asks once.
 */
export async function getShareLinksAction(raw: unknown): Promise<Envelope<{ links: Record<string, ShareLink | null> }>> {
  try {
    const { input } = await guard(raw, {
      schema: LinksInput,
      limit: { key: "/api/v2/share-links", max: 240 },
      messages: { invalid_input: "Pick up to 50 pages to load share links for." },
    });
    const refs = Array.from(new Set(input.keys)).map((k) => parseShareLinkKey(k) as ShareEntityRef);
    const reply = await callService(getShareLinks, { refs, origin: SITE_URL }, (r) =>
      r.ok ? { data: { links: r.data } } : { message: "Could not load share links right now." },
    );
    return ok(reply as { data: { links: Record<string, ShareLink | null> } });
  } catch (error) {
    return toEnvelope(error);
  }
}

const ShareInput = z.object({
  podcastId: z.string().uuid(),
  /** The nominee's profile id or slug. */
  nominee: z.string().trim().min(1).max(160).regex(/^[\w.-]+$/),
  platform: z.enum(RECORDED_SHARE_PLATFORMS),
  /** A signed-out sharer's email (from their own sign-in form), else their analytics id. */
  sharerEmail: z.string().trim().toLowerCase().email().max(320).nullish(),
  anonId: z.string().trim().min(1).max(128).nullish(),
});

/**
 * A guest share, recorded (the page's share count and referral attribution); a signed-in sharer is
 * their profile (the identity cookie). Fire and forget from `useShare`. The `campaign_shared`
 * supporter event the route sent is not sent: the Resend supporter-event sync is deprecated.
 */
export async function recordShareAction(raw: unknown): Promise<Envelope<{ recorded: boolean }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: ShareInput,
      limit: { key: "/api/v2/nomination-shares", max: 60 },
      messages: { invalid_input: "That share could not be recorded." },
    });
    const sharer = { profileId: viewer?.profile_id ?? null, email: input.sharerEmail ?? null, anonId: input.anonId ?? null };
    const reply = await callService(recordShare, { podcastId: input.podcastId, nominee: input.nominee, platform: input.platform, sharer }, (r) =>
      r.ok ? { data: { recorded: r.data.isNew } } : { message: "That share could not be recorded." },
    );
    return ok(reply as { data: { recorded: boolean } });
  } catch (error) {
    return toEnvelope(error);
  }
}
