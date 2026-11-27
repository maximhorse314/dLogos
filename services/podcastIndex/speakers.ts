import { and, asc, count, eq, inArray, isNotNull, ne, notExists, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { episodeSpeakers, episodeTranscriptSegments, episodes, podcastHosts, podcasts, profiles } from "@/db/schema";
import { normalizeEpisodeGuid } from "@/constants/episodeGuid";
import { AppError } from "@/lib/errors";
import { nameNorm, nameTokens } from "@/schemas/podcast-index";
import { nameIs, personColumns, resolvePerson } from "@/services/profiles";
import { topNomineeIds } from "./nominees";
import type { ExistingSpeakerRow, SpeakerEpisode, SpeakerProfile, SpeakerRowWrite, SpeakerSegmentRow } from "./speakerTypes";

/**
 * WHO SPOKE IN AN EPISODE (`episode_speakers`): the reads the speakers job plans from, and its two
 * writes. `writeEpisodeSpeakers` replaces the episode's rows in one transaction; `linkSpeakerGroup`
 * is the admin's decision about one show's name. A locked row is an admin decision: no job ever
 * overwrites it. One profile per episode is a unique index, so links are cleared before a rewrite.
 */

/** A person as resolution scores them: the person row plus their categories. */
export const speakerProfileColumns = { ...personColumns, categories: profiles.categories };

/** Prior speakers are read from this many recent rows, covering at most PRIOR_EPISODES episodes. */
const PRIOR_ROWS = 500;
export const PRIOR_EPISODES = 50;
/** Show notes name a handful of X accounts; more than this is spam, not guests. */
const MAX_NOTE_HANDLES = 25;

const iso = (t: string | null): string | null => (t ? new Date(t).toISOString() : null);
const fullName = (p: { first_name: string | null; last_name: string | null }) => [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
const asProfile = (row: unknown) => row as SpeakerProfile;

export async function getSpeakerEpisode(db: Db, { episodeId }: { episodeId: string }): Promise<SpeakerEpisode | null> {
  const [row] = await db
    .select({
      id: episodes.id,
      podcast_id: episodes.podcastId,
      title: episodes.title,
      description: episodes.description,
      date_published: episodes.datePublished,
      podcast_name: podcasts.name,
      podcast_categories: podcasts.categories,
    })
    .from(episodes)
    .leftJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(eq(episodes.id, episodeId))
    .limit(1);
  if (!row) return null;
  return { ...row, title: row.title ?? "", date_published: iso(row.date_published), podcast_categories: row.podcast_categories ?? [] };
}

/** Every transcript segment of the episode, in order. */
export async function listSpeakerSegments(db: Db, { episodeId }: { episodeId: string }): Promise<SpeakerSegmentRow[]> {
  return db
    .select({
      idx: episodeTranscriptSegments.idx,
      start_ms: episodeTranscriptSegments.startMs,
      end_ms: episodeTranscriptSegments.endMs,
      speaker: episodeTranscriptSegments.speaker,
      speaker_label: episodeTranscriptSegments.speakerLabel,
      text: episodeTranscriptSegments.text,
    })
    .from(episodeTranscriptSegments)
    .where(eq(episodeTranscriptSegments.episodeId, episodeId))
    .orderBy(asc(episodeTranscriptSegments.idx));
}

/** The show's hosts (`podcast_hosts`), primary first. */
export async function listShowHostProfiles(db: Db, { podcastId }: { podcastId: string }): Promise<SpeakerProfile[]> {
  const rows = await db
    .select(speakerProfileColumns)
    .from(podcastHosts)
    .innerJoin(profiles, eq(profiles.id, podcastHosts.profileId))
    .where(eq(podcastHosts.podcastId, podcastId))
    .orderBy(asc(podcastHosts.position));
  return rows.map(asProfile);
}

/** People already resolved on the show's most recent episodes (at most PRIOR_EPISODES), this episode excluded, most recent first. */
export async function listPriorSpeakerProfiles(db: Db, { podcastId, excludeEpisodeId }: { podcastId: string; excludeEpisodeId: string }): Promise<SpeakerProfile[]> {
  const rows = await db
    .select({ episode_id: episodeSpeakers.episodeId, profile: speakerProfileColumns })
    .from(episodeSpeakers)
    .innerJoin(profiles, eq(profiles.id, episodeSpeakers.profileId))
    .where(
      and(
        eq(episodeSpeakers.podcastId, podcastId),
        eq(episodeSpeakers.resolution, "resolved"),
        isNotNull(episodeSpeakers.profileId),
        ne(episodeSpeakers.episodeId, excludeEpisodeId),
      ),
    )
    .orderBy(sql`${episodeSpeakers.publishedAt} desc nulls last`)
    .limit(PRIOR_ROWS);
  const seenEpisodes = new Set<string>();
  const out = new Map<string, SpeakerProfile>();
  for (const r of rows) {
    if (!seenEpisodes.has(r.episode_id)) {
      if (seenEpisodes.size >= PRIOR_EPISODES) break;
      seenEpisodes.add(r.episode_id);
    }
    if (!out.has(r.profile.id)) out.set(r.profile.id, asProfile(r.profile));
  }
  return Array.from(out.values());
}

/** People by id, in no particular order; a deleted id is left out. */
export async function listSpeakerProfiles(db: Db, { ids }: { ids: string[] }): Promise<SpeakerProfile[]> {
  if (ids.length === 0) return [];
  const rows = await db.select(speakerProfileColumns).from(profiles).where(inArray(profiles.id, Array.from(new Set(ids))));
  return rows.map(asProfile);
}

/** The people fans vote onto the show (`topNomineeIds`), most voted first. */
export async function listNomineeProfiles(db: Db, { podcastId }: { podcastId: string }): Promise<SpeakerProfile[]> {
  const ids = await topNomineeIds(db, { podcastId });
  const byId = new Map((await listSpeakerProfiles(db, { ids })).map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is SpeakerProfile => Boolean(p));
}

/**
 * Profiles whose full name is exactly one of these names (folded): first name and the rest of the
 * name matched case-insensitively, then compared folded. A single word never queries: a first name
 * alone names nobody.
 */
export async function findSpeakerProfilesByName(db: Db, { names }: { names: string[] }): Promise<SpeakerProfile[]> {
  const lists = await Promise.all(
    names.map(async (name) => {
      const tokens = nameTokens(name);
      if (tokens.length < 2) return [];
      const rows = await db
        .select(speakerProfileColumns)
        .from(profiles)
        .where(nameIs(tokens[0], tokens.slice(1).join(" ")))
        .limit(10);
      return rows.map(asProfile).filter((p) => nameNorm(fullName(p)) === nameNorm(name));
    }),
  );
  const out = new Map<string, SpeakerProfile>();
  for (const p of lists.flat()) out.set(p.id, p);
  return Array.from(out.values());
}

/**
 * The profiles of X accounts an episode's show notes name (`@handle`, x.com links): finding the
 * profile of an X account, through the shared resolver (`profiles.resolvePerson`), then read with
 * their categories.
 */
export async function findSpeakerProfilesByHandles(db: Db, { handles }: { handles: string[] }): Promise<SpeakerProfile[]> {
  const unique = Array.from(new Set(handles.map((h) => h.replace(/^@/, "").toLowerCase()).filter(Boolean))).slice(0, MAX_NOTE_HANDLES);
  if (unique.length === 0) return [];
  const found = await Promise.all(unique.map((h) => resolvePerson(db, `@${h}`)));
  const ids = found.filter((p) => p?.x_handle && unique.includes(p.x_handle.replace(/^@/, ""))).map((p) => p!.id);
  return listSpeakerProfiles(db, { ids });
}

/** The profiles of dLogos links an episode's show notes carry. */
export async function findSpeakerProfilesBySlugs(db: Db, { slugs }: { slugs: string[] }): Promise<SpeakerProfile[]> {
  if (slugs.length === 0) return [];
  const rows = await db.select(speakerProfileColumns).from(profiles).where(inArray(profiles.slug, Array.from(new Set(slugs))));
  return rows.map(asProfile);
}

/** The episode's speaker rows as they are now (the planner keeps the locked ones). */
export async function listEpisodeSpeakerRows(db: Db, { episodeId }: { episodeId: string }): Promise<ExistingSpeakerRow[]> {
  return db
    .select({ id: episodeSpeakers.id, label: episodeSpeakers.label, name: episodeSpeakers.name, profile_id: episodeSpeakers.profileId, locked: episodeSpeakers.locked })
    .from(episodeSpeakers)
    .where(eq(episodeSpeakers.episodeId, episodeId));
}

/**
 * An episode by its show's slug and its feed guid (the gold set's keys; the guid compared normalized,
 * as episodes store it): `podcastId` null when the show is not in this database, `episodeId` null
 * when the episode is not.
 */
export async function findEpisodeByShowGuid(db: Db, { podcastSlug, guid }: { podcastSlug: string; guid: string }): Promise<{ podcastId: string | null; episodeId: string | null }> {
  const [row] = await db
    .select({ podcastId: podcasts.id, episodeId: episodes.id })
    .from(podcasts)
    .leftJoin(episodes, and(eq(episodes.podcastId, podcasts.id), eq(episodes.guid, normalizeEpisodeGuid(guid))))
    .where(eq(podcasts.slug, podcastSlug))
    .limit(1);
  return { podcastId: row?.podcastId ?? null, episodeId: row?.episodeId ?? null };
}

const excluded = (column: string) => sql.raw(`excluded.${column}`);
const segmentKey = sql`coalesce(${episodeTranscriptSegments.speakerLabel}, ${episodeTranscriptSegments.speaker})`;

/**
 * One episode's speakers, atomically (the dropped `write_episode_speakers`). Locks the episode,
 * deletes the unlocked labelled rows whose label is gone, clears the unlocked profile links (one
 * profile per episode is checked row by row, so a run that swaps two people between labels would
 * collide), upserts the rows by label without ever touching a locked one, renames the transcript
 * segments the map names (by their diarization label, else their current speaker), and stamps the
 * episode's `speaker_map` and `speakers_identified_at`. Returns the episode's row count.
 * `episode_not_found` for an unknown episode.
 */
export async function writeEpisodeSpeakers(
  db: Db,
  { episodeId, rows, map }: { episodeId: string; rows: SpeakerRowWrite[]; map: Record<string, string> },
): Promise<number> {
  return db.transaction(async (tx) => {
    const [episode] = await tx
      .select({ podcastId: episodes.podcastId, publishedAt: episodes.datePublished, map: episodes.speakerMap })
      .from(episodes)
      .where(eq(episodes.id, episodeId))
      .for("update");
    if (!episode) throw new AppError("episode_not_found");

    const locked = await tx
      .select({ label: episodeSpeakers.label, name: episodeSpeakers.name, profileId: episodeSpeakers.profileId, first: profiles.firstName, last: profiles.lastName })
      .from(episodeSpeakers)
      .leftJoin(profiles, eq(profiles.id, episodeSpeakers.profileId))
      .where(and(eq(episodeSpeakers.episodeId, episodeId), eq(episodeSpeakers.locked, true)));
    const lockedLabels = new Set(locked.map((r) => r.label));
    const lockedProfiles = new Set(locked.map((r) => r.profileId).filter(Boolean));
    const writable = rows.filter((r) => !lockedLabels.has(r.label)).map((r) =>
      r.profile_id && lockedProfiles.has(r.profile_id)
        ? { ...r, profile_id: null, resolution: "needs_review" as const, resolution_method: null, confidence: null }
        : r,
    );
    const effectiveMap = { ...map };
    const currentMap = episode.map as Record<string, string> | null;
    for (const r of locked) {
      if (r.label) effectiveMap[r.label] = (r.profileId && currentMap?.[r.label]) || [r.first, r.last].filter(Boolean).join(" ").trim() || r.name;
    }
    const labels = rows.map((r) => r.label);
    await tx
      .delete(episodeSpeakers)
      .where(
        and(
          eq(episodeSpeakers.episodeId, episodeId),
          isNotNull(episodeSpeakers.label),
          eq(episodeSpeakers.locked, false),
          labels.length ? notInArray(episodeSpeakers.label, labels) : undefined,
        ),
      );
    await tx
      .update(episodeSpeakers)
      .set({ profileId: null })
      .where(and(eq(episodeSpeakers.episodeId, episodeId), eq(episodeSpeakers.locked, false), isNotNull(episodeSpeakers.profileId)));

    if (writable.length) {
      await tx
        .insert(episodeSpeakers)
        .values(
          writable.map((r) => ({
            episodeId,
            podcastId: episode.podcastId,
            publishedAt: episode.publishedAt,
            label: r.label,
            name: r.name,
            nameNorm: r.name_norm,
            role: r.role,
            speakingMs: r.speaking_ms,
            turns: r.turns,
            firstSpokenMs: r.first_spoken_ms,
            nameSource: r.name_source,
            profileId: r.profile_id,
            resolution: r.resolution,
            resolutionMethod: r.resolution_method,
            confidence: r.confidence,
            candidates: r.candidates ?? null,
            evidence: r.evidence,
            descriptor: r.descriptor,
            identity: r.identity ?? null,
          })),
        )
        .onConflictDoUpdate({
          target: [episodeSpeakers.episodeId, episodeSpeakers.label],
          targetWhere: isNotNull(episodeSpeakers.label),
          set: {
            publishedAt: excluded("published_at"),
            name: excluded("name"),
            nameNorm: excluded("name_norm"),
            role: excluded("role"),
            speakingMs: excluded("speaking_ms"),
            turns: excluded("turns"),
            firstSpokenMs: excluded("first_spoken_ms"),
            nameSource: excluded("name_source"),
            profileId: excluded("profile_id"),
            resolution: excluded("resolution"),
            resolutionMethod: excluded("resolution_method"),
            confidence: excluded("confidence"),
            candidates: excluded("candidates"),
            evidence: excluded("evidence"),
            descriptor: excluded("descriptor"),
            identity: excluded("identity"),
            updatedAt: sql`now()`,
          },
          setWhere: eq(episodeSpeakers.locked, false),
        });
    }

    const entries = Object.entries(effectiveMap);
    if (entries.length) {
      // One statement, so every segment is matched against its label before any is renamed.
      const renamed = sql`case ${segmentKey} ${sql.join(
        entries.map(([key, value]) => sql`when ${key} then ${value}`),
        sql` `,
      )} end`;
      await tx
        .update(episodeTranscriptSegments)
        .set({ speaker: renamed })
        .where(
          and(
            eq(episodeTranscriptSegments.episodeId, episodeId),
            inArray(segmentKey, entries.map(([key]) => key)),
            sql`${episodeTranscriptSegments.speaker} is distinct from ${renamed}`,
          ),
        );
    }

    await tx.update(episodes).set({ speakerMap: effectiveMap, speakersIdentifiedAt: sql`now()` }).where(eq(episodes.id, episodeId));

    const [total] = await tx.select({ n: count() }).from(episodeSpeakers).where(eq(episodeSpeakers.episodeId, episodeId));
    return Number(total?.n ?? 0);
  });
}

/**
 * The admin's decision about one show's name (the dropped `link_speaker_group`): per episode, the
 * longest unlocked row of that name is linked to the profile and locked, never in an episode where
 * the profile already speaks; each linked labelled row renames its segments and patches the
 * episode's `speaker_map` with `display`. Returns how many rows it linked.
 */
export async function linkSpeakerGroup(
  db: Db,
  { podcastId, nameNorm: norm, profileId, display }: { podcastId: string; nameNorm: string; profileId: string; display: string },
): Promise<number> {
  return db.transaction(async (tx) => {
    // Use the writer's lock order (episode, then speaker rows), including multi-episode groups.
    const affected = tx.select({ id: episodeSpeakers.episodeId }).from(episodeSpeakers)
      .where(and(eq(episodeSpeakers.podcastId, podcastId), eq(episodeSpeakers.nameNorm, norm), eq(episodeSpeakers.locked, false)));
    await tx.select({ id: episodes.id }).from(episodes).where(inArray(episodes.id, affected)).orderBy(asc(episodes.id)).for("update");
    const x = alias(episodeSpeakers, "x");
    const y = alias(episodeSpeakers, "y");
    const longestPerEpisode = tx
      .selectDistinctOn([x.episodeId], { id: x.id })
      .from(x)
      .where(
        and(
          eq(x.podcastId, podcastId),
          eq(x.nameNorm, norm),
          eq(x.locked, false),
          notExists(
            tx
              .select({ one: sql`1` })
              .from(y)
              .where(and(eq(y.episodeId, x.episodeId), eq(y.profileId, profileId))),
          ),
        ),
      )
      .orderBy(x.episodeId, sql`${x.speakingMs} desc nulls last`);
    const linked = await tx
      .update(episodeSpeakers)
      .set({ profileId, resolution: "resolved", resolutionMethod: "manual", confidence: 1, locked: true, updatedAt: sql`now()` })
      .where(inArray(episodeSpeakers.id, longestPerEpisode))
      .returning({ episodeId: episodeSpeakers.episodeId, label: episodeSpeakers.label });

    for (const row of linked) {
      if (!row.label) continue;
      await tx
        .update(episodeTranscriptSegments)
        .set({ speaker: display })
        .where(and(eq(episodeTranscriptSegments.episodeId, row.episodeId), eq(segmentKey, row.label)));
      await tx
        .update(episodes)
        .set({ speakerMap: sql`coalesce(${episodes.speakerMap}, '{}'::jsonb) || jsonb_build_object(${row.label}::text, ${display}::text)` })
        .where(eq(episodes.id, row.episodeId));
    }
    return linked.length;
  });
}
