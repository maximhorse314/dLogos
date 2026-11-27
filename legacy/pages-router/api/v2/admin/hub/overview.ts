// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/overview 404s. Its logic lives in services/admin hubOverview, called in process by hubOverviewAction (app/_shared/admin/hubActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { requireHubAccess } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { parseEntityRef, managedPodcastId } from "@/lib/api/hub/entityRef";
import type { HubNominationPledging, HubOverview, HubProfileView, HubStat } from "@/components/admin/hub/types";
import { readNominationPledging, showPledgeSetting } from "@/lib/pledging/pledgeSwitch";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/admin/hub/overview?kind=&podcast=&profile=
 *
 * The live half of the hub's momentum snapshot. Everything it reports comes from
 * ONE rpc (`hub_overview_counts`), which counts nomination_signatures and
 * nomination_shares and nothing else.
 *
 * THE RULE THIS FILE EXISTS TO KEEP: a field the rpc did not supply stays `null`.
 * `?? 0` anywhere below would turn "we did not measure this" into "this is zero",
 * and the hub renders the second as a fact about the page. `next` and `lastPost`
 * are null for the same reason — the milestone reads land in phase 3b, so today
 * the honest answer is "unknown", not a placeholder.
 *
 * Stat ids and labels match the phase-1 fixtures exactly (components/admin/hub/
 * data/fixtures/*), because the sections were built against those ids.
 */

type Counts = Record<string, unknown>;

/** A JSON number stays a number; anything else (null, absent, a string) is unknown. */
function num(counts: Counts, key: string): number | null {
  const value = counts[key];
  return typeof value === "number" ? value : null;
}

/** "Richard Heart, 1,186 votes" — or null, when either half is missing. */
function topLabel(counts: Counts, nameKey: string, votesKey: string): string | null {
  const name = counts[nameKey];
  const votes = num(counts, votesKey);
  if (typeof name !== "string" || !name.trim() || votes == null) return null;
  return `${name}, ${votes.toLocaleString("en-US")} votes`;
}

/**
 * The speaker entity's own view-override, straight off profiles.page_config —
 * no RPC, one extra cheap select scoped to this one column. `undefined` for a
 * podcast/nomination entity (no fan/speaker duality to override there).
 */
async function loadProfileView(
  serviceClient: import("@supabase/supabase-js").SupabaseClient,
  ref: { kind: "podcast" | "speaker" | "nomination"; profileId?: string | null },
): Promise<HubProfileView | undefined> {
  if (ref.kind !== "speaker" || !ref.profileId) return undefined;
  const { data, error } = await serviceClient
    .from("profiles")
    .select("page_config")
    .eq("id", ref.profileId)
    .maybeSingle();
  if (error) {
    console.error("[admin/hub/overview] profile view read failed:", error);
    return null;
  }
  const config = (data as { page_config?: { view_override?: unknown } } | null)?.page_config;
  const override = config?.view_override;
  return override === "speaker" || override === "fan" ? override : null;
}

/**
 * A podcast entity's pledging switch, `podcasts.page_config.pledge_enabled`: on for
 * every nomination on the show. A show that never set it follows the global default
 * (`pledge_enabled_by_default`), and `isDefault` says so. `undefined` for a speaker or
 * nomination entity; `null` when the read failed, so the hub says "unknown" rather than "off".
 */
async function loadPledgeEnabled(
  serviceClient: import("@supabase/supabase-js").SupabaseClient,
  ref: { kind: "podcast" | "speaker" | "nomination"; podcastId?: string | null },
): Promise<{ enabled: boolean; isDefault: boolean } | null | undefined> {
  if (ref.kind !== "podcast" || !ref.podcastId) return undefined;
  const [{ data, error }, gating] = await Promise.all([
    serviceClient.from("podcasts").select("page_config").eq("id", ref.podcastId).maybeSingle(),
    getPledgeGating(serviceClient),
  ]);
  if (error) {
    console.error("[admin/hub/overview] pledge switch read failed:", error);
    return null;
  }
  return showPledgeSetting((data as { page_config?: unknown } | null)?.page_config, gating.enabledByDefault);
}

/**
 * A nomination entity's pledging: the show's switch, the nomination's own override and
 * what fans get, by the one rule (lib/pledging/pledgeSwitch.ts). `undefined` for a podcast
 * or speaker entity; `null` when a read failed, so the hub says "unknown" rather than "off".
 */
async function loadNominationPledging(
  serviceClient: import("@supabase/supabase-js").SupabaseClient,
  ref: { kind: "podcast" | "speaker" | "nomination"; podcastId?: string | null; profileId?: string | null },
): Promise<HubNominationPledging | null | undefined> {
  if (ref.kind !== "nomination" || !ref.podcastId || !ref.profileId) return undefined;
  try {
    return await readNominationPledging(serviceClient, ref.podcastId, ref.profileId);
  } catch (error) {
    console.error("[admin/hub/overview] nomination pledging read failed:", error);
    return null;
  }
}

/** Phase 3b fills these in; until then they are unknown, not empty. */
const PENDING_STATS: HubStat[] = [
  { id: "next", label: "Next milestone", value: null },
  { id: "lastPost", label: "Last post", value: null },
];

function statsFor(kind: "podcast" | "speaker" | "nomination", counts: Counts): HubStat[] {
  if (kind === "nomination") {
    return [
      { id: "votes", label: "Votes", value: num(counts, "votes") },
      { id: "votes7d", label: "Votes, last 7 days", value: num(counts, "votes_7d") },
      { id: "comments", label: "Comments", value: num(counts, "comments") },
      { id: "shares", label: "Shares", value: num(counts, "shares") },
      ...PENDING_STATS,
    ];
  }
  if (kind === "podcast") {
    return [
      { id: "votes", label: "Votes across nominations", value: num(counts, "votes") },
      { id: "votes7d", label: "Votes, last 7 days", value: num(counts, "votes_7d") },
      { id: "nominations", label: "Guests nominated", value: num(counts, "nominations") },
      { id: "top", label: "Top guest", value: topLabel(counts, "top_guest_name", "top_guest_votes") },
      ...PENDING_STATS,
    ];
  }
  return [
    { id: "votes", label: "Votes across shows", value: num(counts, "votes") },
    { id: "votes7d", label: "Votes, last 7 days", value: num(counts, "votes_7d") },
    { id: "shows", label: "Shows nominated on", value: num(counts, "shows") },
    { id: "top", label: "Top show", value: topLabel(counts, "top_show_name", "top_show_votes") },
    ...PENDING_STATS,
  ];
}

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
    const [countsResult, profileView, pledgeEnabled, nominationPledging] = await Promise.all([
      gate.serviceClient.rpc("hub_overview_counts", {
        p_kind: ref.kind,
        p_podcast_id: ref.podcastId ?? null,
        p_profile_id: ref.profileId ?? null,
      }),
      loadProfileView(gate.serviceClient, ref),
      loadPledgeEnabled(gate.serviceClient, ref),
      loadNominationPledging(gate.serviceClient, ref),
    ]);
    if (countsResult.error) {
      console.error("[admin/hub/overview] rpc failed:", countsResult.error);
      return res.status(500).json(errorResponse("read_failed", "Could not load this page's numbers."));
    }

    const counts = (countsResult.data && typeof countsResult.data === "object" ? countsResult.data : {}) as Counts;
    const overview: HubOverview = {
      stats: statsFor(ref.kind, counts),
      nextMilestone: null,
      lastPost: null,
      ...(profileView !== undefined ? { profileView } : {}),
      ...(pledgeEnabled !== undefined
        ? { pledgeEnabled: pledgeEnabled?.enabled ?? null, pledgeEnabledIsDefault: pledgeEnabled?.isDefault ?? null }
        : {}),
      ...(nominationPledging !== undefined ? { nominationPledging } : {}),
    };
    return res.status(200).json(successResponse(overview));
  } catch (error) {
    console.error("[admin/hub/overview] GET error:", error);
    return res.status(500).json(errorResponse("read_failed", "Could not load this page's numbers."));
  }
}
