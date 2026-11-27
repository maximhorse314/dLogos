import type { NextApiRequest, NextApiResponse } from "next";
import { requireHubAccess } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import type { ApiResponse } from "@/types/api";
import { shareCardCodes } from "@/lib/share-templates/registry";

/**
 * POST /api/v2/admin/hub/seo-preview/clear-variant
 *
 * Deletes the stored object(s) for ONE tone code (`gd`/`gc`/`gt`/`gr`/`gh` for a
 * nomination, `pd` for a podcast, `sd` for a speaker) so the SEO Preview
 * section's Regenerate button gets a genuinely fresh render rather than an
 * upsert over the same bytes at the same URL — matching this codebase's
 * existing convention (`invalidate.ts`) of deleting before the next `ensure*`
 * regenerates, rather than trusting an upsert to bust every cache in between.
 *
 * ONLY the deterministic tone codes are accepted here. Custom uploads have
 * their own delete (`uploads/[slot].ts`) — this route never touches them.
 *
 * This route only clears the old object; the hub then calls
 * `regenerateShareCardAction`, which draws the card on the server
 * (services/shareImages) into the path this route just emptied.
 */

/** The stored codes per kind, from the registry. */
const TONE_CODES_BY_KIND: Record<string, readonly string[]> = {
  nomination: shareCardCodes("nomination"),
  podcast: shareCardCodes("podcast"),
  speaker: shareCardCodes("speaker"),
};

const BUCKET = "seo-images";

function cleanKey(v: string | null | undefined): string | null {
  const t = v?.trim().replace(/^@/, "").toLowerCase();
  return t ? t : null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req, "body")),
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req, "body");
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", "That page could not be identified. Reload and try again."));
  }

  const code = typeof req.body?.code === "string" ? req.body.code.trim().toLowerCase() : "";
  const allowed = TONE_CODES_BY_KIND[ref.kind] ?? [];
  if (!allowed.includes(code)) {
    return res.status(400).json(errorResponse("invalid_code", "That is not a variant this page can regenerate."));
  }

  try {
    const paths = new Set<string>();

    if (ref.kind === "podcast") {
      const { data: pod, error } = await gate.serviceClient.from("podcasts").select("slug").eq("id", ref.podcastId!).maybeSingle();
      if (error) throw error;
      const slug = (pod as { slug?: string | null } | null)?.slug;
      if (slug) paths.add(`share/podcast/${slug}/${code}.jpg`);
    } else if (ref.kind === "speaker") {
      const { data: prof, error } = await gate.serviceClient.from("profiles").select("slug, x_handle").eq("id", ref.profileId!).maybeSingle();
      if (error) throw error;
      const row = prof as { slug?: string | null; x_handle?: string | null } | null;
      const slug = cleanKey(row?.slug);
      const handle = cleanKey(row?.x_handle);
      if (slug) paths.add(`share/speaker/${slug}/${code}.jpg`);
      if (handle && handle !== slug) paths.add(`share/speaker/${handle}/${code}.jpg`);
    } else {
      const [{ data: pod, error: podError }, { data: prof, error: profError }] = await Promise.all([
        gate.serviceClient.from("podcasts").select("slug").eq("id", ref.podcastId!).maybeSingle(),
        gate.serviceClient.from("profiles").select("slug, x_handle").eq("id", ref.profileId!).maybeSingle(),
      ]);
      if (podError) throw podError;
      if (profError) throw profError;
      const podSlug = (pod as { slug?: string | null } | null)?.slug;
      const row = prof as { slug?: string | null; x_handle?: string | null } | null;
      const slug = cleanKey(row?.slug);
      const handle = cleanKey(row?.x_handle);
      if (podSlug) {
        if (slug) paths.add(`share/guest/${podSlug}/${slug}/${code}.jpg`);
        if (handle && handle !== slug) paths.add(`share/guest/${podSlug}/${handle}/${code}.jpg`);
      }
    }

    if (paths.size === 0) {
      // Nothing to remove is not a failure — an entity with no slug yet has
      // nothing stored, and the next generate simply creates it fresh.
      return res.status(200).json(successResponse({ removed: 0 }));
    }

    const { error: removeError } = await gate.serviceClient.storage.from(BUCKET).remove(Array.from(paths));
    if (removeError) {
      console.error("[admin/hub/seo-preview/clear-variant] remove failed:", removeError);
      return res.status(500).json(errorResponse("clear_failed", "Could not clear the old image. Try again."));
    }

    return res.status(200).json(successResponse({ removed: paths.size }));
  } catch (error) {
    console.error("[admin/hub/seo-preview/clear-variant] error:", error);
    return res.status(500).json(errorResponse("clear_failed", "Could not clear the old image. Try again."));
  }
}
