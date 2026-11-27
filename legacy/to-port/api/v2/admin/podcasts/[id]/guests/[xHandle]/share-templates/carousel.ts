// DEPRECATED (architecture v2, 2026-10-12): replaced by the Admin Hub's share-card routes (/api/v2/admin/hub/uploads, /carousel). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { requireAdmin } from "@/lib/api/adminGate";
import {
  setCarouselPositions,
  resolveNomineeProfileId,
  isCarouselSlotMissingError,
} from "@/lib/share-templates/customTemplatesDb";

/**
 * The LEGACY per-nomination carousel order, kept at its old URL for the old admin
 * dialog and repointed at `custom_share_templates`. The column is
 * `carousel_position` there; the two-pass clear-then-set (which the partial
 * unique index makes mandatory) lives in `setCarouselPositions`, so this route
 * and the hub's carousel route cannot drift into two different reorder rules —
 * including its refusal to order a slot with no image (400) and its admission that
 * a failed set leaves the carousel possibly cleared, since the two passes are not
 * transactional. Both messages are worded identically in both routes on purpose.
 */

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

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ order: number[] }>>,
) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["PUT"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const podcastId = String(req.query.id ?? "");
  const xHandle = String(req.query.xHandle ?? "").replace(/^@/, "").toLowerCase();
  if (!podcastId) return res.status(400).json(errorResponse("bad_request", "That podcast could not be identified."));
  if (!xHandle) return res.status(400).json(errorResponse("bad_request", "That nominee could not be identified."));

  const raw = (req.body as { order?: unknown })?.order;
  const order = Array.isArray(raw) ? raw.map(Number) : null;
  if (!order || order.some((n) => !Number.isInteger(n) || n < 1 || n > 9)) {
    return res.status(400).json(errorResponse("bad_request", "That carousel order could not be read."));
  }
  if (new Set(order).size !== order.length) {
    return res.status(400).json(errorResponse("bad_request", "A card can only appear once in the carousel."));
  }

  const { id: profileId, error: profileErr } = await resolveNomineeProfileId(gate.serviceClient, xHandle);
  if (profileErr) {
    console.error("[admin/share-templates/carousel] nominee lookup failed:", profileErr);
    return res.status(500).json(errorResponse("read_failed", "That nominee could not be loaded. Try again."));
  }
  if (!profileId) return res.status(404).json(errorResponse("nominee_not_found", "That nominee is not on file."));

  try {
    const { error, cleared } = await setCarouselPositions(
      gate.serviceClient,
      { kind: "nomination", podcastId, profileId },
      order
    );
    if (error) {
      console.error("[admin/share-templates/carousel] write failed:", error);
      return res.status(500).json(errorResponse("save_failed", cleared ? CLEARED_MESSAGE : NOT_SAVED_MESSAGE));
    }
  } catch (error) {
    if (isCarouselSlotMissingError(error)) {
      return res.status(400).json(errorResponse("bad_request", `Slot ${error.slot} has no image yet.`));
    }
    console.error("[admin/share-templates/carousel] PUT error:", error);
    return res.status(500).json(errorResponse("save_failed", CLEARED_MESSAGE));
  }

  return res.status(200).json(successResponse({ order }, "Carousel order saved."));
}
