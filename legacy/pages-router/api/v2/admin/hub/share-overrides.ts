// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/share-overrides 404s. Its logic lives in services/admin saveHubShareOverrides, called in process by saveHubShareOverridesAction (app/_shared/admin/hubActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireHubAccess } from "@/lib/api/adminGate";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { HubEntityRefSchema, type HubEntityRef } from "@/schemas/adminHub";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import {
  stripBlankOverrides,
  type ShareOverrides,
} from "@/lib/share-templates/effectiveImages";
import type { ApiResponse } from "@/types/api";
import { redrawStoredShareImages } from "@/services/shareImages";

/**
 * PATCH /api/v2/admin/hub/share-overrides
 *
 * The admin write half of the persisted-override pair. Its one hard requirement is
 * that `page_config` is a SINGLE JSONB column with several independent writers
 * (layout, hero, pledge config, sections). So this reads the current blob and
 * re-writes it with `share_overrides` as the only key it touches — a layout save
 * and an image save can then land in either order without clobbering each other.
 *
 * A blank value means "clear this key" (that is how the hub's inputs express a
 * reset), and when NOTHING survives the strip the key is removed outright rather
 * than stored as `{}` — an empty object reads as "an override was set" to the next
 * person looking at the row, and to any `!!config.share_overrides` check.
 */

const BodySchema = HubEntityRefSchema.and(z.object({ overrides: ShareOverridesSchema }));

type PageConfig = Record<string, unknown>;

async function readConfig(client: SupabaseClient, ref: HubEntityRef): Promise<PageConfig> {
  const query =
    ref.kind === "podcast"
      ? client.from("podcasts").select("page_config").eq("id", ref.podcastId!)
      : ref.kind === "speaker"
        ? client.from("profiles").select("page_config").eq("id", ref.profileId!)
        : client
            .from("podcast_nomination_metadata")
            .select("page_config")
            .eq("podcast_id", ref.podcastId!)
            .eq("nominee_profile_id", ref.profileId!);

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  const config = (data as { page_config?: unknown } | null)?.page_config;
  if (!config || typeof config !== "object") return {};
  const next = { ...(config as PageConfig) };
  // Defence in depth: re-validate whatever is already stored under the key before
  // carrying it forward. A value that drifted (an old key, a non-URL) must not be
  // written back out under a schema that would now reject it.
  if (next.share_overrides !== undefined) {
    const parsed = ShareOverridesSchema.safeParse(next.share_overrides);
    if (!parsed.success) {
      console.warn("[share-overrides] stored share_overrides did not validate; dropping it:", parsed.error.issues);
      delete next.share_overrides;
    }
  }
  return next;
}

async function writeConfig(
  client: SupabaseClient,
  ref: HubEntityRef,
  page_config: PageConfig
): Promise<{ error: { message?: string } | null }> {
  if (ref.kind === "podcast") {
    return client.from("podcasts").update({ page_config }).eq("id", ref.podcastId!);
  }
  if (ref.kind === "speaker") {
    return client.from("profiles").update({ page_config }).eq("id", ref.profileId!);
  }
  // A nomination may have no metadata row yet — the page renders fine without one,
  // so an override is the thing that creates it.
  return client
    .from("podcast_nomination_metadata")
    .upsert(
      { podcast_id: ref.podcastId!, nominee_profile_id: ref.profileId!, page_config },
      { onConflict: "podcast_id,nominee_profile_id" }
    );
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req, "body")),
    allowedMethods: ["PATCH"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json(errorResponse("invalid_body", "Those share settings could not be read. Check the image links and try again."));
  }

  const { overrides, ...ref } = parsed.data;
  const stripped = stripBlankOverrides(overrides);
  const hasAny = Object.keys(stripped).length > 0;

  try {
    const next = await readConfig(gate.serviceClient, ref);
    if (hasAny) next.share_overrides = stripped;
    else delete next.share_overrides;

    const { error } = await writeConfig(gate.serviceClient, ref, next);
    if (error) {
      console.error("[admin/hub/share-overrides] write failed:", error);
      return res.status(500).json(errorResponse("save_failed", "That did not go through. Try again."));
    }

    // The page's stored images state these overrides and live at fixed addresses, so the save
    // redraws them on the server (fire and forget, overwriting in place; never fails the save).
    redrawStoredShareImages(ref);
    console.info("[share-overrides] saved", { kind: ref.kind });

    return res.status(200).json(
      successResponse(
        { share_overrides: hasAny ? stripped : null },
        "Share images saved for this page. Its cards redraw with the change."
      )
    );
  } catch (error) {
    console.error("[admin/hub/share-overrides] PATCH error:", error);
    return res.status(500).json(errorResponse("save_failed", "That did not go through. Try again."));
  }
}
