// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/links 404s. Its logic lives in services/urlAliases (hubLinks.ts), called in process by the link actions in app/_shared/admin/hubActions.ts. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireHubAccess } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { HubAliasCreateSchema, HubAliasSchema, HubAliasToggleSchema, type HubEntityRef } from "@/schemas/adminHub";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import type { HubLink } from "@/components/admin/hub/types";
import type { ApiResponse } from "@/types/api";

/**
 * GET    /api/v2/admin/hub/links?kind=&podcast=&profile=            → this page's aliases
 * GET    /api/v2/admin/hub/links?kind=…&check=<alias>               → is that alias free?
 * POST   /api/v2/admin/hub/links   { kind, podcastId, profileId, alias }
 * PATCH  /api/v2/admin/hub/links   { kind, podcastId, profileId, alias, disabled }
 * DELETE /api/v2/admin/hub/links?kind=…&alias=<alias>
 *
 * THE CHECK IS ADVISORY AND THE INSERT IS AUTHORITATIVE. Availability is read
 * without a lock, so two admins typing the same alias at once both see "free";
 * the UNIQUE index settles it and the loser gets a 409 with a sentence, not a
 * 500. The panel disables Confirm on a taken alias to make that rare, not to
 * make it impossible — that is the table's job.
 *
 * DELETE IS SCOPED TO THE ENTITY as well as the alias: the hub is open on one
 * page, and a request that names another page's link is answered 404 rather than
 * removing it. Without the scope, a stale panel could delete a link it is not
 * looking at. PATCH is scoped the same way.
 *
 * The link a stored card prints can change with any write here: the panel
 * redraws the page's cards on the server right after (`regenerateShareImageAction`).
 * See docs/features/short-links/architecture.md.
 */

interface LinkRow {
  id: string;
  alias: string;
  disabled: boolean;
  created_at: string;
  source: "admin" | "auto";
}

const LINK_COLUMNS = "id, alias, disabled, created_at, source";

/** `shared` is the alias the view `share_link_aliases` picks for this page. */
function toLink(row: LinkRow, shared: string | null): HubLink {
  return {
    id: row.id,
    alias: row.alias,
    disabled: row.disabled,
    createdAt: row.created_at,
    source: row.source,
    shared: row.alias === shared,
  };
}

/** The alias shares and cards use for this page, or null when there is none. */
async function sharedAlias(client: SupabaseClient, ref: HubEntityRef): Promise<string | null> {
  let query = client.from("share_link_aliases").select("alias").eq("entity_type", ref.kind);
  query = ref.podcastId ? query.eq("podcast_id", ref.podcastId) : query.is("podcast_id", null);
  query = ref.profileId ? query.eq("profile_id", ref.profileId) : query.is("profile_id", null);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return (data as { alias?: string } | null)?.alias ?? null;
}

/** A failed read marks nothing Shared rather than failing the panel. */
async function sharedAliasOrNull(client: SupabaseClient, ref: HubEntityRef): Promise<string | null> {
  try {
    return await sharedAlias(client, ref);
  } catch (error) {
    console.error("[admin/hub/links] shared read failed:", error);
    return null;
  }
}

/** `.is` for the NULL half — `.eq(col, null)` matches no row in SQL. */
function scoped(client: SupabaseClient, ref: HubEntityRef) {
  let query = client.from("url_aliases").select(LINK_COLUMNS).eq("entity_type", ref.kind);
  query = ref.podcastId ? query.eq("podcast_id", ref.podcastId) : query.is("podcast_id", null);
  query = ref.profileId ? query.eq("profile_id", ref.profileId) : query.is("profile_id", null);
  return query;
}

const TAKEN_MESSAGE = "That link is taken.";
const ENTITY_MISSING_MESSAGE = "That page could not be identified. Reload and try again.";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  // PATCH carries its ref in the body like POST, so the manager gate reads it there too.
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req, req.method === "POST" || req.method === "PATCH" ? "body" : "query")),
    allowedMethods: ["GET", "POST", "PATCH", "DELETE"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const ref = parseEntityRef(req, req.method === "POST" || req.method === "PATCH" ? "body" : "query");
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", ENTITY_MISSING_MESSAGE));
  }

  if (req.method === "GET") {
    const rawCheck = Array.isArray(req.query.check) ? req.query.check[0] : req.query.check;

    // Availability: answers about the ALIAS, which is unique across every page,
    // so it deliberately ignores the entity scope. A malformed candidate is
    // "not available" with the reason, never a 400 — the panel asks this on
    // every keystroke and a red toast per character is not feedback.
    if (typeof rawCheck === "string") {
      const parsed = HubAliasSchema.safeParse(rawCheck);
      if (!parsed.success) {
        return res.status(200).json(successResponse({ alias: rawCheck.trim().toLowerCase(), available: false, reason: "format" as const }));
      }
      const alias = parsed.data;
      try {
        const { data, error } = await gate.serviceClient.from("url_aliases").select("id").eq("alias", alias).maybeSingle();
        if (error) {
          console.error("[admin/hub/links] check failed:", error);
          return res.status(500).json(errorResponse("read_failed", "Could not check that link. Try again."));
        }
        return res.status(200).json(successResponse({ alias, available: !data, reason: data ? ("taken" as const) : null }));
      } catch (error) {
        console.error("[admin/hub/links] check error:", error);
        return res.status(500).json(errorResponse("read_failed", "Could not check that link. Try again."));
      }
    }

    try {
      // The list query is built first; the Shared read runs beside it.
      const list = scoped(gate.serviceClient, ref).order("created_at", { ascending: false }).limit(100);
      const [{ data, error }, shared] = await Promise.all([list, sharedAliasOrNull(gate.serviceClient, ref)]);
      if (error) {
        console.error("[admin/hub/links] read failed:", error);
        return res.status(500).json(errorResponse("read_failed", "Could not load the links for this page."));
      }
      return res.status(200).json(successResponse(((data ?? []) as LinkRow[]).map((row) => toLink(row, shared))));
    } catch (error) {
      console.error("[admin/hub/links] GET error:", error);
      return res.status(500).json(errorResponse("read_failed", "Could not load the links for this page."));
    }
  }

  if (req.method === "DELETE") {
    const rawAlias = Array.isArray(req.query.alias) ? req.query.alias[0] : req.query.alias;
    const parsed = HubAliasSchema.safeParse(rawAlias ?? "");
    if (!parsed.success) {
      return res.status(400).json(errorResponse("bad_request", "That is not one of this page's links."));
    }
    try {
      let query = gate.serviceClient.from("url_aliases").delete().eq("alias", parsed.data).eq("entity_type", ref.kind);
      query = ref.podcastId ? query.eq("podcast_id", ref.podcastId) : query.is("podcast_id", null);
      query = ref.profileId ? query.eq("profile_id", ref.profileId) : query.is("profile_id", null);
      const { data, error } = await query.select("id");
      if (error) {
        console.error("[admin/hub/links] delete failed:", error);
        return res.status(500).json(errorResponse("delete_failed", "That link did not come down. Try again."));
      }
      if (!data || data.length === 0) {
        return res.status(404).json(errorResponse("not_found", "That is not one of this page's links."));
      }
      return res.status(200).json(successResponse({ alias: parsed.data }, "Link removed."));
    } catch (error) {
      console.error("[admin/hub/links] DELETE error:", error);
      return res.status(500).json(errorResponse("delete_failed", "That link did not come down. Try again."));
    }
  }

  if (req.method === "PATCH") {
    const parsed = HubAliasToggleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(errorResponse("bad_request", "That is not one of this page's links."));
    }
    try {
      let query = gate.serviceClient
        .from("url_aliases")
        .update({ disabled: parsed.data.disabled })
        .eq("alias", parsed.data.alias)
        .eq("entity_type", ref.kind);
      query = ref.podcastId ? query.eq("podcast_id", ref.podcastId) : query.is("podcast_id", null);
      query = ref.profileId ? query.eq("profile_id", ref.profileId) : query.is("profile_id", null);
      const { data, error } = await query.select(LINK_COLUMNS);
      if (error) {
        console.error("[admin/hub/links] toggle failed:", error);
        return res.status(500).json(errorResponse("save_failed", "That link did not change. Try again."));
      }
      if (!data || data.length === 0) {
        return res.status(404).json(errorResponse("not_found", "That is not one of this page's links."));
      }
      const shared = await sharedAliasOrNull(gate.serviceClient, ref);
      const message = parsed.data.disabled ? "Link turned off." : "Link turned on.";
      return res.status(200).json(successResponse(toLink(data[0] as LinkRow, shared), message));
    } catch (error) {
      console.error("[admin/hub/links] PATCH error:", error);
      return res.status(500).json(errorResponse("save_failed", "That link did not change. Try again."));
    }
  }

  const parsed = HubAliasCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json(errorResponse("bad_request", "A link is 3 to 60 characters, lowercase letters, numbers and single hyphens."));
  }

  try {
    const { data, error } = await gate.serviceClient
      .from("url_aliases")
      .insert({
        alias: parsed.data.alias,
        entity_type: ref.kind,
        podcast_id: ref.podcastId ?? null,
        profile_id: ref.profileId ?? null,
        // From the gate, like every other created_by in this schema. It is
        // nullable because the custom-JWT path has no Supabase user.
        created_by: gate.adminUserId,
      })
      .select(LINK_COLUMNS)
      .single();

    // 23505 is the UNIQUE index doing the real collision check. The advisory one
    // ran before the admin typed the rest of the word.
    if (error && (error as { code?: string }).code === "23505") {
      return res.status(409).json(errorResponse("alias_taken", TAKEN_MESSAGE));
    }
    // 23503 is a ref that no longer names a row: the page was deleted while a
    // panel was open. "Try again." is advice that cannot work, so it answers the
    // route's own could-not-identify sentence instead.
    if (error && (error as { code?: string }).code === "23503") {
      return res.status(404).json(errorResponse("entity_missing", ENTITY_MISSING_MESSAGE));
    }
    if (error || !data) {
      console.error("[admin/hub/links] insert failed:", error);
      return res.status(500).json(errorResponse("save_failed", "That link did not save. Try again."));
    }
    const shared = await sharedAliasOrNull(gate.serviceClient, ref);
    return res.status(201).json(successResponse(toLink(data as LinkRow, shared), "Link created."));
  } catch (error) {
    console.error("[admin/hub/links] POST error:", error);
    return res.status(500).json(errorResponse("save_failed", "That link did not save. Try again."));
  }
}
