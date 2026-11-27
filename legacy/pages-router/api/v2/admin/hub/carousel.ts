// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/carousel 404s. Its logic lives in services/admin saveHubCarousel, called in process by saveHubCarouselAction (app/_shared/admin/hubActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { requireHubAccess } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { HubCarouselSchema } from "@/schemas/adminHub";
import { setCarouselPositions, isCarouselSlotMissingError } from "@/lib/share-templates/customTemplatesDb";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import type { ApiResponse } from "@/types/api";

/**
 * PUT /api/v2/admin/hub/carousel  { kind, podcastId, profileId, slots: number[] }
 *
 * `slots` is the carousel IN ORDER: the first entry becomes position 1, which is
 * also the page's default OG image. Anything not listed leaves the carousel.
 *
 * An EMPTY list is a real instruction ("take everything out"), not a no-op — the
 * only way to empty a carousel is to send one, so it must not be short-circuited.
 *
 * The two-pass write (clear all, then set 1..n) lives in `setCarouselPositions`,
 * because `carousel_position` carries a partial unique index per entity and the
 * order of the passes is what keeps an ordinary reorder legal. It validates every
 * slot BEFORE clearing and throws for one with no image, which is a 400 here — a
 * slot with nothing in it cannot be ordered, and skipping it would save a different
 * order than the one that was sent.
 *
 * The failure message depends on WHERE it failed, which `setCarouselPositions`
 * reports as `cleared`. Past the clear pass the two passes are not transactional,
 * so the carousel really may be empty and the message says so. Before it (the
 * pre-flight read failing) nothing was written at all and the saved order stands,
 * so the same sentence there would send an admin to rebuild what they already have.
 */

/** Honest about the non-transactional two-pass write — see the header. */
const CLEARED_MESSAGE =
  "The carousel could not be saved and may have been cleared. Reload and set the order again.";

/**
 * The pre-flight read failed, so nothing was written and the carousel that was
 * already saved is untouched. Distinct from CLEARED_MESSAGE on purpose: telling
 * an admin their order "may have been cleared" here would send them to rebuild
 * something that is still exactly as they left it.
 */
const NOT_SAVED_MESSAGE =
  "The carousel could not be saved. The order you had is still saved. Try again.";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req, "body")),
    allowedMethods: ["PUT"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req, "body");
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", "That page could not be identified. Reload and try again."));
  }

  const parsed = HubCarouselSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("bad_request", "That carousel order could not be read. Reload and try again."));
  }

  // A repeated slot would ask for two positions on one row; the last write would
  // win silently and the saved order would not be the one that was sent.
  const slots = parsed.data.slots;
  if (new Set(slots).size !== slots.length) {
    return res.status(400).json(errorResponse("bad_request", "A card can only appear once in the carousel."));
  }

  try {
    const { error, cleared } = await setCarouselPositions(
      gate.serviceClient,
      { kind: ref.kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null },
      slots
    );
    if (error) {
      console.error("[admin/hub/carousel] write failed:", error);
      return res.status(500).json(errorResponse("save_failed", cleared ? CLEARED_MESSAGE : NOT_SAVED_MESSAGE));
    }
    return res.status(200).json(successResponse({ slots }, "Carousel order saved."));
  } catch (error) {
    if (isCarouselSlotMissingError(error)) {
      return res.status(400).json(errorResponse("bad_request", `Slot ${error.slot} has no image yet.`));
    }
    console.error("[admin/hub/carousel] PUT error:", error);
    return res.status(500).json(errorResponse("save_failed", CLEARED_MESSAGE));
  }
}
