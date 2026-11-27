import type { SupabaseClient } from "@supabase/supabase-js";
import { entityDisplayName, resolvePoll, type RawPollRow } from "@/services/polls";
import type { Poll, PollStatus, PollVoter } from "@/services/polls";

/**
 * Reads for the polls surfaces.
 *
 * The subject join is expressed once, here, as PostgREST embeds with explicit
 * FK hints — four nullable FKs to three tables means the hint is required or
 * PostgREST cannot tell which relationship you mean.
 */
/**
 * PostgREST rejects whitespace inside a select (PGRST100, "unexpected )"), so
 * this is authored readably and compacted at module load. Learned the hard way:
 * a formatted multi-line select typechecks, unit-tests and lints perfectly, then
 * 500s on the first real request.
 *
 * `profiles` has NO `name` column — it carries first_name / last_name /
 * username, composed into a display name by resolve.ts. `podcasts.name` is real.
 */
export const POLL_SELECT = `
  id, slug, kind, archetype, question, stake, categories, status, source,
  subject_type, votes_count, opened_at, decided_at, outcome, evidence,
  needs_link, created_at,
  options:poll_options (
    id, position, label, votes_count, is_winner,
    option_podcast_id, option_profile_id,
    option_podcast:podcasts!poll_options_option_podcast_id_fkey (id, name, slug, image_url),
    option_profile:profiles!poll_options_option_profile_id_fkey (id, first_name, last_name, username, slug, image_url)
  ),
  nomination:podcast_nomination_metadata!polls_subject_nomination_id_fkey (
    id, podcast_id, nominee_profile_id,
    nominee:profiles!podcast_nomination_metadata_nominee_profile_id_fkey (id, first_name, last_name, username, slug, image_url),
    podcast:podcasts!podcast_nomination_metadata_podcast_id_fkey (id, name, slug, image_url)
  ),
  speaker:profiles!polls_subject_speaker_id_fkey (id, first_name, last_name, username, slug, image_url),
  podcast:podcasts!polls_subject_podcast_id_fkey (id, name, slug, image_url)
`.replace(/\s+/g, "");

/** What the public may see. Hidden and draft polls are invisible by RLS too. */
export const PUBLIC_STATUSES: PollStatus[] = ["open", "decided"];

export interface ListPollsFilters {
  subjectType?: string;
  subjectId?: string;
  podcastId?: string;
  speakerId?: string;
  nominationId?: string;
  category?: string;
  status?: PollStatus[];
  limit?: number;
  offset?: number;
  sort?: "most" | "new";
}

export async function listPolls(
  client: SupabaseClient,
  filters: ListPollsFilters = {},
  opts: { includeAdminFields?: boolean; withVoters?: boolean } = {},
): Promise<{ polls: Poll[]; total: number }> {
  const limit = Math.min(Math.max(filters.limit ?? 24, 1), 100);
  const offset = Math.max(filters.offset ?? 0, 0);

  let q = client
    .from("polls")
    .select(POLL_SELECT, { count: "exact" })
    .in("status", filters.status ?? PUBLIC_STATUSES);

  if (filters.subjectType) q = q.eq("subject_type", filters.subjectType);
  if (filters.speakerId) q = q.eq("subject_speaker_id", filters.speakerId);
  if (filters.podcastId) q = q.eq("subject_podcast_id", filters.podcastId);
  if (filters.nominationId) q = q.eq("subject_nomination_id", filters.nominationId);
  if (filters.category) q = q.contains("categories", [filters.category]);

  q =
    filters.sort === "new"
      ? q.order("created_at", { ascending: false })
      : q.order("votes_count", { ascending: false }).order("created_at", { ascending: false });

  const { data, error, count } = await q.range(offset, offset + limit - 1);
  if (error) throw new Error(`listPolls: ${error.message}`);

  const polls = ((data ?? []) as unknown as RawPollRow[]).map((r) => resolvePoll(r, opts));
  if (opts.withVoters && polls.length > 0) {
    const byPoll = await getPollVoters(client, polls.map((p) => p.id));
    for (const p of polls) p.voters = byPoll[p.id] ?? [];
  }
  return { polls, total: count ?? 0 };
}

export async function getPollBySlug(
  client: SupabaseClient,
  slug: string,
  opts: { includeAdminFields?: boolean; allowNonPublic?: boolean; withVoters?: boolean } = {},
): Promise<Poll | null> {
  let q = client.from("polls").select(POLL_SELECT).eq("slug", slug).limit(1);
  if (!opts.allowNonPublic) q = q.in("status", PUBLIC_STATUSES);
  const { data, error } = await q;
  if (error) throw new Error(`getPollBySlug: ${error.message}`);
  const row = (data ?? [])[0] as unknown as RawPollRow | undefined;
  if (!row) return null;
  const poll = resolvePoll(row, opts);
  if (opts.withVoters) poll.voters = (await getPollVoters(client, [poll.id]))[poll.id] ?? [];
  return poll;
}

/**
 * Which option (if any) this viewer already picked. Separate from the poll read
 * so the poll itself stays CDN-cacheable while the viewer's own state does not.
 */
export async function getViewerVote(
  client: SupabaseClient,
  pollId: string,
  voter: { profileId?: string | null; anonId?: string | null },
): Promise<string | null> {
  if (!voter.profileId && !voter.anonId) return null;
  let q = client.from("poll_votes").select("option_id").eq("poll_id", pollId).limit(1);
  q = voter.profileId ? q.eq("profile_id", voter.profileId) : q.eq("anon_id", voter.anonId as string);
  const { data, error } = await q;
  if (error) return null;
  return (data ?? [])[0]?.option_id ?? null;
}

/**
 * Faces for the voter stack on a card.
 *
 * ONE query for a whole page of polls, grouped in memory, rather than a join
 * per card. Anonymous voters have no profile and are therefore absent by
 * construction — a poll answered only by signed-out fans shows its count and no
 * faces, which is the truth rather than a borrowed one.
 */
export async function getPollVoters(
  client: SupabaseClient,
  pollIds: string[],
  perPoll = 4,
): Promise<Record<string, PollVoter[]>> {
  if (pollIds.length === 0) return {};
  const { data, error } = await client
    .from("poll_votes")
    .select(
      "poll_id,created_at,profile:profiles!poll_votes_profile_id_fkey(id,first_name,last_name,username,slug,image_url)",
    )
    .in("poll_id", pollIds)
    .not("profile_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(pollIds.length * perPoll * 4);
  if (error) return {};

  const out: Record<string, PollVoter[]> = {};
  for (const row of (data ?? []) as unknown as RawVoteRow[]) {
    const profile = row.profile;
    if (!profile?.id) continue;
    const bucket = (out[row.poll_id] ??= []);
    if (bucket.length >= perPoll) continue;
    if (bucket.some((v) => v.id === profile.id)) continue;
    bucket.push({
      id: profile.id,
      name: entityDisplayName(profile),
      image: profile.image_url ?? null,
    });
  }
  return out;
}

interface RawVoteRow {
  poll_id: string;
  created_at: string;
  profile?: {
    id?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    username?: string | null;
    slug?: string | null;
    image_url?: string | null;
  } | null;
}

/** Slugs for the sitemap and for `getStaticPaths`-style prefetching. */
export async function listPublicPollSlugs(client: SupabaseClient, limit = 500): Promise<string[]> {
  const { data, error } = await client
    .from("polls")
    .select("slug")
    .in("status", PUBLIC_STATUSES)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []).map((r: { slug: string }) => r.slug);
}
