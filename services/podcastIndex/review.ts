import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodeSpeakers, episodes, podcasts, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { createPersonFromWeb } from "@/services/profiles";
import type { CachedWebPerson } from "@/services/webPeopleSearch";
import { addShowAlias, aliasKindFor } from "./aliases";
import { requeueForIdentification } from "./identify";
import { linkSpeakerGroup } from "./speakers";
import type { AmbiguousRow, IdentityGroup, LinkedGroup, ReviewCandidate, SpeakerReview, UnmatchedGroup } from "./speakerTypes";

/**
 * THE /admin "Podcast index" REVIEW (spec §8.5): the speakers the job could not decide, the web
 * identities that share a name with existing profiles, and the decisions about them. A decision about
 * a name applies to the whole group (same show, same folded name) and a link teaches an alias, so the
 * same name is never reviewed twice. Who may decide is the action's guard (dLogos admins).
 */

/** One `episode_speakers` row as the review reads it, with its show's name and its episode's title. */
export interface ReviewRow {
  id: string;
  podcast_id: string;
  podcast_name: string;
  episode_id: string;
  episode_title: string;
  published_at: string | null;
  label: string | null;
  name: string;
  name_norm: string;
  role: string;
  speaking_ms: number | null;
  resolution: string;
  evidence: string | null;
  descriptor: string | null;
  candidates: Array<{ profile_id: string; score: number }> | null;
  identity: Record<string, unknown> | null;
}

/** The newest rows a pane reads; the panes show at most this many ambiguous rows and name groups. */
const REVIEW_ROWS = 1000;
const MAX_AMBIGUOUS = 50;
const MAX_GROUPS = 100;
const GROUP_EPISODES = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fullName = (p: { first_name: string | null; last_name: string | null }) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
const iso = (t: string | null): string | null => (t ? new Date(t).toISOString() : null);

const reviewColumns = {
  id: episodeSpeakers.id,
  podcast_id: episodeSpeakers.podcastId,
  podcast_name: podcasts.name,
  episode_id: episodeSpeakers.episodeId,
  episode_title: episodes.title,
  published_at: episodeSpeakers.publishedAt,
  label: episodeSpeakers.label,
  name: episodeSpeakers.name,
  name_norm: episodeSpeakers.nameNorm,
  role: episodeSpeakers.role,
  speaking_ms: episodeSpeakers.speakingMs,
  resolution: episodeSpeakers.resolution,
  evidence: episodeSpeakers.evidence,
  descriptor: episodeSpeakers.descriptor,
  candidates: episodeSpeakers.candidates,
  identity: episodeSpeakers.identity,
};

type RawRow = { [K in keyof typeof reviewColumns]: unknown };
const toReviewRow = (r: RawRow): ReviewRow =>
  ({
    ...r,
    podcast_name: (r.podcast_name as string | null) ?? "",
    episode_title: (r.episode_title as string | null) ?? "",
    published_at: iso(r.published_at as string | null),
  }) as ReviewRow;

function reviewRows(db: Db) {
  return db
    .select(reviewColumns)
    .from(episodeSpeakers)
    .leftJoin(podcasts, eq(podcasts.id, episodeSpeakers.podcastId))
    .leftJoin(episodes, eq(episodes.id, episodeSpeakers.episodeId));
}

/** Unmatched rows grouped by show and folded name, most frequent first, with at most five of their episodes. */
export function groupUnmatched(rows: ReviewRow[]): UnmatchedGroup[] {
  const groups = new Map<string, UnmatchedGroup>();
  for (const r of rows) {
    const key = `${r.podcast_id}|${r.name_norm}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        row_id: r.id,
        podcast_id: r.podcast_id,
        podcast_name: r.podcast_name,
        name_norm: r.name_norm,
        name: r.name,
        resolution: r.resolution === "not_found" ? "not_found" : "unmatched",
        rows: 0,
        episodes: [],
      };
      groups.set(key, g);
    }
    g.rows++;
    if (g.episodes.length < GROUP_EPISODES) g.episodes.push({ episode_id: r.episode_id, title: r.episode_title, published_at: r.published_at });
  }
  return Array.from(groups.values()).sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
}

async function profileCards(db: Db, ids: string[]): Promise<Map<string, { name: string; slug: string | null }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: profiles.id, slug: profiles.slug, first_name: profiles.firstName, last_name: profiles.lastName })
    .from(profiles)
    .where(inArray(profiles.id, ids));
  return new Map(rows.map((p) => [p.id, { name: fullName(p), slug: p.slug }]));
}

const toCandidates = (ids: Array<{ profile_id: string; score: number }>, cards: Map<string, { name: string; slug: string | null }>): ReviewCandidate[] =>
  ids.map((c) => ({ profile_id: c.profile_id, score: c.score, name: cards.get(c.profile_id)?.name ?? "", slug: cards.get(c.profile_id)?.slug ?? null }));

/** Review: speakers. The ambiguous rows with their candidates side by side, and the names without a profile, grouped. */
export async function listSpeakerReview(db: Db): Promise<SpeakerReview> {
  const rows = (
    await reviewRows(db)
      .where(and(inArray(episodeSpeakers.resolution, ["ambiguous", "unmatched", "not_found"]), eq(episodeSpeakers.locked, false)))
      .orderBy(sql`${episodeSpeakers.publishedAt} desc nulls last`)
      .limit(REVIEW_ROWS)
  ).map(toReviewRow);
  const ambiguousRows = rows.filter((r) => r.resolution === "ambiguous").slice(0, MAX_AMBIGUOUS);
  const cards = await profileCards(db, Array.from(new Set(ambiguousRows.flatMap((r) => (r.candidates ?? []).map((c) => c.profile_id)))));
  const ambiguous: AmbiguousRow[] = ambiguousRows.map((r) => ({
    id: r.id,
    podcast_id: r.podcast_id,
    podcast_name: r.podcast_name,
    episode_id: r.episode_id,
    episode_title: r.episode_title,
    published_at: r.published_at,
    name: r.name,
    role: r.role,
    speaking_ms: r.speaking_ms,
    evidence: r.evidence,
    descriptor: r.descriptor,
    candidates: toCandidates(r.candidates ?? [], cards),
  }));
  return { ambiguous, unmatched: groupUnmatched(rows.filter((r) => r.resolution !== "ambiguous")).slice(0, MAX_GROUPS) };
}

const existingIds = (r: ReviewRow) => ((r.identity?.existing_profile_ids as unknown[] | undefined) ?? []).filter((id): id is string => typeof id === "string");

/** Review: identities. A web identity found for a name that existing profiles share, one group per show and name. */
export async function listIdentityReview(db: Db): Promise<IdentityGroup[]> {
  const rows = (
    await reviewRows(db)
      .where(and(eq(episodeSpeakers.resolution, "needs_review"), eq(episodeSpeakers.locked, false)))
      .orderBy(desc(episodeSpeakers.createdAt))
      .limit(REVIEW_ROWS)
  ).map(toReviewRow);
  const groups = new Map<string, { first: ReviewRow; rows: number }>();
  for (const r of rows) {
    const key = `${r.podcast_id}|${r.name_norm}`;
    const g = groups.get(key);
    if (g) g.rows++;
    else groups.set(key, { first: r, rows: 1 });
  }
  const cards = await profileCards(db, Array.from(new Set(Array.from(groups.values()).flatMap((g) => existingIds(g.first)))));
  return Array.from(groups.values()).map(({ first: r, rows: n }) => {
    const person = (r.identity?.person as CachedWebPerson | undefined) ?? null;
    return {
      row_id: r.id,
      podcast_id: r.podcast_id,
      podcast_name: r.podcast_name,
      episode_title: r.episode_title,
      name: r.name,
      descriptor: r.descriptor,
      rows: n,
      person: person ? { name: person.name, headline: person.headline, profiles: person.profiles.map((p) => ({ platform: p.platform, url: p.url })) } : null,
      existing: toCandidates(existingIds(r).map((id) => ({ profile_id: id, score: 0 })), cards),
    };
  });
}

async function loadReviewRow(db: Db, rowId: string): Promise<ReviewRow> {
  const [row] = await reviewRows(db).where(eq(episodeSpeakers.id, rowId)).limit(1);
  if (!row) throw new AppError("speaker_row_not_found");
  return toReviewRow(row);
}

/**
 * The profile an admin names: its id, or its slug (bare, or a pasted dLogos profile link). A person is
 * their profile, never their X handle, so an `@handle` names nobody here.
 */
export async function resolveReviewProfile(db: Db, { ref }: { ref: string }): Promise<{ id: string; slug: string | null; first_name: string | null; last_name: string | null } | null> {
  const r = ref.trim().replace(/^https?:\/\/[^/]+\/(?:profiles\/)?/i, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (!r || r.startsWith("@")) return null;
  const [row] = await db
    .select({ id: profiles.id, slug: profiles.slug, first_name: profiles.firstName, last_name: profiles.lastName })
    .from(profiles)
    .where(UUID.test(r) ? eq(profiles.id, r) : eq(profiles.slug, r.toLowerCase()))
    .limit(1);
  return row ?? null;
}

/**
 * Link a row's group (its show and name) to a profile: the name becomes a show alias of the person,
 * then every unlocked row of it is linked under the person's name (`linkSpeakerGroup`), in one
 * transaction. `speaker_row_not_found`, `speaker_profile_not_found`.
 */
export async function linkReviewGroup(db: Db, { rowId, profile }: { rowId: string; profile: string }): Promise<LinkedGroup> {
  return db.transaction(async (tx) => {
    const row = await loadReviewRow(tx, rowId);
    const person = await resolveReviewProfile(tx, { ref: profile });
    if (!person) throw new AppError("speaker_profile_not_found");
    const display = fullName(person) || row.name;
    await addShowAlias(tx, { profileId: person.id, podcastId: row.podcast_id, alias: row.name, aliasNorm: row.name_norm, kind: aliasKindFor(row.name, display) });
    const linked = await linkSpeakerGroup(tx, { podcastId: row.podcast_id, nameNorm: row.name_norm, profileId: person.id, display });
    return { linked, name: display };
  });
}

/** Send a row's group to identification (on-demand). Returns how many rows now wait on it. `speaker_row_not_found`. */
export async function sendReviewGroupToIdentify(db: Db, { rowId }: { rowId: string }): Promise<number> {
  const row = await loadReviewRow(db, rowId);
  return requeueForIdentification(db, { podcastId: row.podcast_id, nameNorm: row.name_norm, name: row.name, descriptor: row.descriptor, episodeId: row.episode_id });
}

/**
 * Settle a row's group without a profile: "not_a_person" (an ad read, a clip) unlinks and unnames it;
 * "ignore" only takes it out of the queue. Either locks it, so no job asks again. Returns how many rows.
 * `speaker_row_not_found`.
 */
export async function markReviewGroup(db: Db, { rowId, mark }: { rowId: string; mark: "not_a_person" | "ignore" }): Promise<number> {
  const row = await loadReviewRow(db, rowId);
  const values = mark === "not_a_person" ? { locked: true, resolution: "unnamed", profileId: null } : { locked: true };
  const changed = await db
    .update(episodeSpeakers)
    .set({ ...values, updatedAt: sql`now()` })
    .where(and(eq(episodeSpeakers.podcastId, row.podcast_id), eq(episodeSpeakers.nameNorm, row.name_norm), eq(episodeSpeakers.locked, false)))
    .returning({ id: episodeSpeakers.id });
  return changed.length;
}

/**
 * The admin confirms the web identity is a different person from the profiles sharing the name: a
 * separate profile is made from the stored pick (`profiles.createPersonFromWeb`, forced past the
 * same-name check), then the group is linked to it. `speaker_row_not_found`, `speaker_no_identity`.
 */
export async function createFromReviewIdentity(db: Db, { rowId }: { rowId: string }): Promise<LinkedGroup> {
  const row = await loadReviewRow(db, rowId);
  const identity = row.identity as { person?: CachedWebPerson; query?: string; provider?: string } | null;
  if (!identity?.person) throw new AppError("speaker_no_identity");
  const made = await createPersonFromWeb(db, {
    person: identity.person,
    provenance: { query: identity.query ?? identity.person.name, provider: identity.provider ?? "unknown" },
    force: true,
  });
  if (!made.profile) throw new AppError("internal", { details: { reason: "no_profile" } });
  return linkReviewGroup(db, { rowId, profile: made.profile.id });
}
