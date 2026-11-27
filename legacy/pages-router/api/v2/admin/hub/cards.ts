// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/cards 404s. Its logic lives in services/admin hubCards, called in process by hubCardsAction (app/_shared/admin/hubActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { requireHubAccess } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { listCustomTemplateRows } from "@/lib/share-templates/customTemplatesDb";
import { readShareOverrides } from "@/lib/share-templates/readOverrides";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import { loadHubPledgeParts, type HubPledgeParts } from "@/lib/api/hub/pledgeParts";
import type { HubUploadSlot } from "@/components/admin/hub/types";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/admin/hub/cards?kind=&podcast=&profile=
 *
 * The persisted halves of the card gallery: the nine upload slots, the share
 * overrides, a nomination's custom title (the admin page-heading override
 * the default card draws) and a nomination's pledge position (`pledge`, read
 * here because its stats RPC is service-role only). The candidate FAMILIES are
 * composed in the browser from the entity + the public endpoints, so they are
 * not here.
 *
 * IT MUST NOT RETURN FEWER THAN NINE SLOTS. The grid is nine slots whatever is
 * in them; a list that skips the empty ones reads as "this page has fewer slots"
 * and there is no way to tell the two apart by looking.
 */

const SLOT_COUNT = 9;

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req)),
    allowedMethods: ["GET"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req);
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", "That page could not be identified. Reload and try again."));
  }

  try {
    const { data: rows, error } = await listCustomTemplateRows(gate.serviceClient, {
      kind: ref.kind,
      podcastId: ref.podcastId ?? null,
      profileId: ref.profileId ?? null,
    });
    if (error) {
      console.error("[admin/hub/cards] uploads read failed:", error);
      return res.status(500).json(errorResponse("read_failed", "Could not load the cards for this page."));
    }

    const bySlot = new Map(rows.map((row) => [row.slot, row]));
    const uploads: HubUploadSlot[] = Array.from({ length: SLOT_COUNT }, (_, index) => {
      const slot = index + 1;
      const row = bySlot.get(slot);
      return {
        slot,
        imageUrl: row?.image_url ?? null,
        carouselPosition: row?.carousel_position ?? null,
      };
    });

    // `readShareOverrides` THROWS on a driver error rather than answering null,
    // because a null would render the override form empty over a real stored block
    // and the next save would write that emptiness back. Caught here so the log
    // names which of this route's three reads failed.
    let overrides;
    try {
      overrides = (await readShareOverrides(gate.serviceClient, ref)) ?? {};
    } catch (overridesError) {
      console.error("[admin/hub/cards] overrides read failed:", overridesError);
      return res.status(500).json(errorResponse("read_failed", "Could not load the cards for this page."));
    }

    // The nomination-default card draws the admin's custom title (the same
    // metadata column the page heading reads). Null semantics: absent row,
    // absent column and a blank string are all "no title", never "".
    let customTitle: string | null = null;
    if (ref.kind === "nomination") {
      const { data: meta, error: metaError } = await gate.serviceClient
        .from("podcast_nomination_metadata")
        .select("custom_title")
        .eq("podcast_id", ref.podcastId!)
        .eq("nominee_profile_id", ref.profileId!)
        .maybeSingle();
      if (metaError) {
        console.error("[admin/hub/cards] custom_title read failed:", metaError);
        return res.status(500).json(errorResponse("read_failed", "Could not load the cards for this page."));
      }
      customTitle = ((meta as { custom_title?: string | null } | null)?.custom_title ?? "").trim() || null;
    }

    // The money families draw this. Null for a podcast or speaker, which have none.
    let pledge: HubPledgeParts | null = null;
    if (ref.kind === "nomination") {
      try {
        pledge = await loadHubPledgeParts(gate.serviceClient, ref.podcastId!, ref.profileId!);
      } catch (pledgeError) {
        console.error("[admin/hub/cards] pledge read failed:", pledgeError);
        return res.status(500).json(errorResponse("read_failed", "Could not load the cards for this page."));
      }
    }

    return res.status(200).json(successResponse({ uploads, overrides, customTitle, pledge }));
  } catch (error) {
    console.error("[admin/hub/cards] GET error:", error);
    return res.status(500).json(errorResponse("read_failed", "Could not load the cards for this page."));
  }
}
