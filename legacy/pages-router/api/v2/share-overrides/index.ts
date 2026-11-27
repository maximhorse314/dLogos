import type { NextApiRequest, NextApiResponse } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { HubKindSchema } from "@/schemas/adminHub";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/share-overrides?kind=…&podcast=…&profile=…
 *
 * The public read behind `fetchShareOverrides`. It is PUBLIC because the share-card
 * PREVIEWS draw in an anonymous visitor's browser (`renderDefaultShareCard`), which
 * has no session to authenticate with. (Stored cards are drawn on the server.)
 *
 * It therefore returns ONLY `share_overrides` (plus, for a nomination, its public
 * heading `custom_title`), never the rest of `page_config`
 * (which carries admin layout state, hidden flags and pledge configuration). It
 * reads with the service-role client because `page_config` is admin-written; the
 * narrowing to one key is what makes that safe.
 *
 * A missing entity, a missing row and a missing override all answer the same way:
 * `200 { data: null }`. "Nobody set an override" is a normal answer, not an error.
 * A DB FAILURE IS NOT ONE OF THOSE — it 500s, because answering `null` would tell
 * the generation path "no override exists" and it would then bake the raw image in.
 */

/**
 * NO-STORE, deliberately. An admin saves an override, the route invalidates the
 * cached JPEGs immediately, and a 300s CDN entry would then keep serving the
 * pre-save answer to the very regeneration that was supposed to pick the override
 * up — whichever raced first would stick, and the loser is invisible. This read is
 * two indexed point lookups; correctness is worth more than the round trip.
 */
const CACHE_CONTROL = "no-store";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAG = "[share-overrides GET]";

function one(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  const t = s?.trim();
  return t ? t : undefined;
}

type ConfigRow = { id?: string; page_config?: Record<string, unknown> | null } | null;

/** Throws on a driver error so the handler can 500 rather than answer "no override". */
async function selectOne(
  client: SupabaseClient,
  table: string,
  columns: string,
  filters: Array<[string, string]>
): Promise<ConfigRow> {
  let query = client.from(table).select(columns);
  for (const [column, value] of filters) query = query.eq(column, value);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return (data as ConfigRow) ?? null;
}

/** Podcast by uuid or slug. */
function loadPodcast(client: SupabaseClient, ref: string): Promise<ConfigRow> {
  return selectOne(client, "podcasts", "id, page_config", [[UUID_RE.test(ref) ? "id" : "slug", ref]]);
}

/** Profile by uuid, then slug, then canonical `@lowercase` handle (a14). */
async function loadProfile(client: SupabaseClient, ref: string): Promise<ConfigRow> {
  if (UUID_RE.test(ref)) return selectOne(client, "profiles", "id, page_config", [["id", ref]]);
  const bare = ref.replace(/^@/, "").toLowerCase();
  const bySlug = await selectOne(client, "profiles", "id, page_config", [["slug", bare]]);
  if (bySlug) return bySlug;
  return selectOne(client, "profiles", "id, page_config", [["x_handle", `@${bare}`]]);
}

/**
 * Narrow with the SHARED helper (`overridesFromPageConfig`) so the public read and
 * the hub's card gallery cannot disagree about where the key lives, then
 * re-validate on the way out: the stored blob is admin-written and this is a public
 * response feeding a renderer, so a value that drifted (an old key, a non-URL) is
 * dropped and logged rather than handed on.
 *
 * Only the narrowing is shared, not `readShareOverrides` — that one is id-keyed,
 * and this route has to accept a slug or an `@handle` and resolve it first.
 */
function overridesOf(row: ConfigRow): ShareOverrides | null {
  const value = overridesFromPageConfig(row?.page_config);
  if (!value) return null;
  const parsed = ShareOverridesSchema.safeParse(value);
  if (!parsed.success) {
    console.warn(`${TAG} stored share_overrides did not validate; ignoring it:`, parsed.error.issues);
    return null;
  }
  return parsed.data as ShareOverrides;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  // The wrapper owns method rejection (405) and the OPTIONS preflight — a second
  // method check here would be dead code that only a mocked test could reach.
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 240, windowMs: 60_000 },
  });
  if (!security || !("success" in security) || !security.success) return;

  const kind = HubKindSchema.safeParse(one(req.query.kind));
  const podcastRef = one(req.query.podcast);
  const profileRef = one(req.query.profile);

  const refsMatch =
    kind.success &&
    ((kind.data === "podcast" && !!podcastRef && !profileRef) ||
      (kind.data === "speaker" && !!profileRef && !podcastRef) ||
      (kind.data === "nomination" && !!podcastRef && !!profileRef));

  if (!refsMatch) {
    return res.status(400).json(errorResponse("bad_request", "Pick a page to load share settings for."));
  }

  try {
    const client = createBackendServiceRoleClient();
    res.setHeader("Cache-Control", CACHE_CONTROL);

    if (kind.data === "podcast") {
      return res.status(200).json(successResponse(overridesOf(await loadPodcast(client, podcastRef!))));
    }
    if (kind.data === "speaker") {
      return res.status(200).json(successResponse(overridesOf(await loadProfile(client, profileRef!))));
    }

    // A nomination row is keyed on (podcast_id, nominee_profile_id), so both refs
    // have to be resolved to ids before it can be read at all.
    const [podcast, profile] = await Promise.all([
      loadPodcast(client, podcastRef!),
      loadProfile(client, profileRef!),
    ]);
    // A nomination ALSO answers its heading (`custom_title`): the default card draws
    // it, and a caller drawing that card (the vote re-mint) does not otherwise know
    // it. Always an object for a nomination, so `null` on the client can only mean
    // the read failed.
    if (!podcast?.id || !profile?.id) return res.status(200).json(successResponse({ customTitle: null }));

    const row = (await selectOne(client, "podcast_nomination_metadata", "page_config, custom_title", [
      ["podcast_id", podcast.id],
      ["nominee_profile_id", profile.id],
    ])) as (ConfigRow & { custom_title?: string | null }) | null;
    return res
      .status(200)
      .json(successResponse({ ...(overridesOf(row) ?? {}), customTitle: row?.custom_title?.trim() || null }));
  } catch (error) {
    // NEVER `data: null` here. That is the answer for "no override exists", and a
    // caller that believes it will bake the raw image into a card the admin has
    // already overridden.
    console.error(`${TAG} read failed:`, error);
    return res.status(500).json(errorResponse("read_failed", "Could not load share settings right now."));
  }
}
