import { createBackendServiceRoleClient, createBackendSupabaseClient } from "@/services/backendAuthService";
import type { KOL } from "@/interfaces/kol";
import { TRENDING_PERIOD_DAYS } from "@/constants/trending";

export interface ServerSpeaker {
  x_handle: string; // canonical: lowercase no-@
  /** The speaker's canonical profiles.slug — profile URLs are keyed on this, not x_handle. */
  slug: string | null;
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
  /** Windowed vote count from get_user_list (see api/v2/kols). Null when the row didn't carry one, never coerced to 0, per the live-data rule (a count not given is null, never 0). */
  votes_count_period: number | null;
}

function displayName(row: any): string {
  if (row?.first_name && row?.last_name) return `${row.first_name} ${row.last_name}`;
  if (row?.first_name) return row.first_name;
  if (row?.x_handle) return String(row.x_handle).replace(/^@/, "");
  return "Speaker";
}

function normalize(row: any): ServerSpeaker {
  return {
    x_handle: String(row.x_handle || "").replace(/^@/, "").toLowerCase(),
    slug: row.slug ?? null,
    display_name: displayName(row),
    image_url: row.image_url ?? null,
    bio: row.bio ?? null,
    votes_count: Number(row.votes_count) || 0,
    votes_count_period: typeof row.votes_count_period === "number" ? row.votes_count_period : null,
  };
}

export type SpeakerSortBy = "popularity" | "votes_count" | "votes_count_period";

export async function loadTrendingSpeakers({
  limit = 10,
}: { limit?: number; days?: number } = {}): Promise<ServerSpeaker[]> {
  // get_user_list returns the lifetime total in votes_count_period whenever
  // no window is passed (j279, see app/api/v2/kols/handler.ts). So the window
  // is sent explicitly here, matching that route's default: 30 days, the same
  // window the podcast trending rail already uses.
  return loadSpeakers({ sortBy: "votes_count_period", limit, periodDays: TRENDING_PERIOD_DAYS });
}

export async function loadAllSpeakersForGrid({ limit = 10 }: { limit?: number } = {}): Promise<ServerSpeaker[]> {
  return loadSpeakers({ sortBy: "popularity", limit });
}

// Hard-coded rotation order for the Featured Speaker hero on /speakers.
// Canonical x_handle form: lowercase, no `@`. Source profile data lives in
// `profiles` (profile_type='reserved' for unclaimed speakers; 'user' for
// claimed accounts). The live vote count is computed from `nomination_signatures`
// — the source of truth (see docs/features/database/playbook.md, Key Tables).
const FEATURED_SPEAKER_HANDLES = ["saylor", "ericrweinstein", "kevinhart4real"] as const;

export async function loadFeaturedSpeakers(): Promise<ServerSpeaker[]> {
  const supabase = createBackendSupabaseClient();

  // Match both canonical ("saylor") and legacy-prefixed ("@saylor") storage,
  // since x_handle may be stored with or without the @ prefix.
  const handleOrClause = FEATURED_SPEAKER_HANDLES
    .map((h) => `x_handle.ilike.${h},x_handle.ilike.@${h}`)
    .join(",");

  // Pull profile info from profiles (single source of truth post-consolidation)
  // plus the raw signature rows for vote counting.
  const [profilesRes, signaturesRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("x_handle, slug, first_name, last_name, image_url, bio")
      .or(handleOrClause),
    supabase
      .from("nomination_signatures")
      .select("x_handle")
      .or(handleOrClause),
  ]);

  const normalizeHandle = (h: string | null | undefined) =>
    String(h || "").replace(/^@/, "").toLowerCase();

  const byHandle = new Map<string, any>();
  for (const row of profilesRes.data ?? []) {
    byHandle.set(normalizeHandle(row.x_handle), row);
  }

  // Vote count = number of nomination_signatures rows for the canonical handle.
  const votesByHandle = new Map<string, number>();
  for (const row of signaturesRes.data ?? []) {
    const h = normalizeHandle(row.x_handle);
    votesByHandle.set(h, (votesByHandle.get(h) ?? 0) + 1);
  }

  // Preserve the configured order; skip handles that aren't seeded.
  return FEATURED_SPEAKER_HANDLES
    .map((h) => {
      const row = byHandle.get(h);
      if (!row) return null;
      return normalize({
        x_handle: h,
        slug: row.slug,
        first_name: row.first_name,
        last_name: row.last_name,
        image_url: row.image_url,
        bio: row.bio,
        votes_count: votesByHandle.get(h) ?? 0,
      });
    })
    .filter((s): s is ServerSpeaker => s !== null);
}

async function loadSpeakers({
  sortBy,
  limit,
  periodDays,
}: {
  sortBy: SpeakerSortBy;
  limit: number;
  periodDays?: number;
}): Promise<ServerSpeaker[]> {
  const supabase = createBackendSupabaseClient();
  const { data, error } = await supabase.rpc("get_user_list", {
    sort_by: sortBy,
    items_per_page: limit,
    current_page: 1,
    ...(periodDays === undefined ? {} : { period_days: periodDays }),
  });
  if (error || !Array.isArray(data)) return [];
  return (data as KOL[]).map(normalize);
}

export interface ServerHottestNomination {
  x_handle: string;
  /** The nominee's canonical profiles.slug — guest URLs are keyed on this, not x_handle. */
  slug: string | null;
  display_name: string;
  nominee_image_url?: string | null;
  votes_count: number;
  podcast: { id: string; slug: string; name: string; image_url?: string | null };
}

export async function loadHottestNominationsForSpeakersPage({
  limit = 3,
  days = 7,
  sortBy = "votes",
  podcastId,
  nomineeProfileId,
}: {
  limit?: number;
  days?: number;
  sortBy?: "votes" | "created_at";
  /** One show's nominations only (a podcast page's Spin and Swipe). */
  podcastId?: string;
  /** One person's nominations only, across every show (a speaker page's Spin and Swipe). */
  nomineeProfileId?: string;
} = {}): Promise<ServerHottestNomination[]> {
  // Service role: the count RPC sees every signature (private ones counted, never named; no voter is returned).
  const supabase = createBackendServiceRoleClient();
  const { data, error } = await supabase.rpc("get_podcast_nomination_votes", {
    p_group_by_x_handle: true,
    p_group_by_voter: false,
    p_nominations_per_page: limit,
    p_days: days,
    p_include_nominee: true,
    p_include_podcast: true,
    p_include_voter: false,
    p_include_votes: false,
    p_sort_by: sortBy,
    ...(podcastId ? { p_podcast_id: podcastId } : {}),
    ...(nomineeProfileId ? { p_nominee_profile_id: nomineeProfileId } : {}),
  });
  if (error || !Array.isArray(data)) return [];
  return data
    .filter((r: any) => r?.podcast)
    .map((r: any) => ({
      x_handle: String(r.x_handle || "").replace(/^@/, "").toLowerCase(),
      slug: r.nominee?.slug ?? null,
      display_name: displayName(r.nominee),
      nominee_image_url: r.nominee?.image_url ?? null,
      votes_count: Number(r.votes_count) || 0,
      podcast: {
        id: r.podcast.id,
        slug: r.podcast.slug,
        name: r.podcast.name,
        image_url: r.podcast.image_url ?? null,
      },
    }));
}
