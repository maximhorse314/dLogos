import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { appConfigs, episodeSpeakers, episodes, podcastHosts, podcasts, profiles } from "@/db/schema";
import { isoText, jsonFields, jsonRows, type IdRef } from "@/db/bundle";
import { APPEARANCE_ROLES, DEFAULT_SPEAKER_SETTINGS, PODCAST_INDEX_SETTINGS_KEY, type SpeakerRole } from "@/schemas/podcast-index";

/**
 * WHERE A PERSON HAS APPEARED (spec §4.5, P5): the index's speaker rows that may be shown in public.
 * A row counts when it is a resolved link at or above `speakers.publicMinConfidence` (read from the
 * settings row inside the statement; an admin's link carries confidence 1), in an appearance role or
 * as a host, never on a show the person hosts (`podcast_hosts`), and the person spoke two minutes or the title or description
 * credits them. One rule, used twice: each nomination row's latest appearance on its show
 * (`latestAppearancePerPair`, joined by `services/nominations` lists) and the speaker page's list
 * (`profileAppearancesQuery`).
 */

/** The appearance floor: a 30-second phone-in is not an appearance. */
export const APPEARANCE_FLOOR_MS = 120_000;
const WITH_PER_ROW = 3;

/** `speakers.publicMinConfidence` from the settings row, the default when it is missing or not a number: a
 *  hand-edited row must never fail a public page's read (invalid JSON text still would: edit it as JSON). */
const publicMinConfidence = sql<number>`coalesce((select case when jsonb_typeof(${appConfigs.value}::jsonb #> '{speakers,publicMinConfidence}') = 'number' then (${appConfigs.value}::jsonb #>> '{speakers,publicMinConfidence}')::real end from ${appConfigs} where ${appConfigs.key} = ${PODCAST_INDEX_SETTINGS_KEY}), ${DEFAULT_SPEAKER_SETTINGS.publicMinConfidence})`;

/** Every read here works on an alias of `episode_speakers` (the rule correlates against the outer row). */
const speakers = (name: string) => alias(episodeSpeakers, name);
type SpeakerTable = ReturnType<typeof speakers>;

/** The person is a registered host of the row's show (`podcast_hosts`): never an appearance there, whatever role the naming gave them. */
function hostsTheShow(s: SpeakerTable): SQL<boolean> {
  return sql<boolean>`exists (select 1 from ${podcastHosts} where ${podcastHosts.podcastId} = ${s.podcastId} and ${podcastHosts.profileId} = ${s.profileId})`;
}

/** A resolved link that may be shown in public. */
function publicLink(s: SpeakerTable): SQL {
  return and(isNotNull(s.profileId), eq(s.resolution, "resolved"), sql`${s.confidence} >= ${publicMinConfidence}`)!;
}

/** The row is a public appearance (the whole rule). A `host` row that passes is a guest host: the show's own hosts are left out. */
function publicAppearance(s: SpeakerTable): SQL {
  return and(
    publicLink(s),
    sql`not ${hostsTheShow(s)}`,
    or(inArray(s.role, [...APPEARANCE_ROLES]), eq(s.role, "host")),
    or(sql`${s.speakingMs} >= ${APPEARANCE_FLOOR_MS}`, and(isNull(s.label), inArray(s.nameSource, ["title", "description"]))),
  )!;
}

/** The person has at least one public appearance (the speaker view's default, `services/profiles/layout`). */
export function hasPublicAppearance(profileId: IdRef): SQL<boolean> {
  const s = speakers("has_appearance");
  // An alias in a raw template renders as its name alone: name the table it aliases.
  return sql<boolean>`exists (select 1 from ${episodeSpeakers} as ${sql.identifier("has_appearance")} where ${and(eq(s.profileId, profileId), publicAppearance(s))})`;
}

export interface AppearanceScope {
  podcastId?: IdRef;
  profileId?: IdRef;
}

const inScope = (s: SpeakerTable, { podcastId, profileId }: AppearanceScope) =>
  and(podcastId ? eq(s.podcastId, podcastId) : undefined, profileId ? eq(s.profileId, profileId) : undefined);

/**
 * Each (show, person)'s newest public appearance in scope, as a derived table to join on the pair:
 * `podcastId`, `profileId`, `episodeSlug`, `podcastSlug`, `title`, `publishedAt` (the speaker row's
 * date, else the episode's; undated last).
 */
export function latestAppearancePerPair(db: Db, scope: AppearanceScope) {
  const s = speakers("pair_speaker");
  const publishedAt = sql`coalesce(${s.publishedAt}, ${episodes.datePublished})`;
  return db
    .selectDistinctOn([s.podcastId, s.profileId], {
      podcastId: sql<string>`${s.podcastId}`.as("pa_podcast_id"),
      profileId: sql<string>`${s.profileId}`.as("pa_profile_id"),
      episodeSlug: sql<string>`${episodes.slug}`.as("pa_episode_slug"),
      podcastSlug: sql<string>`${podcasts.slug}`.as("pa_podcast_slug"),
      title: sql<string>`${episodes.title}`.as("pa_title"),
      publishedAt: sql<string | null>`${isoText(publishedAt)}`.as("pa_published_at"),
    })
    .from(s)
    .innerJoin(episodes, eq(episodes.id, s.episodeId))
    .innerJoin(podcasts, eq(podcasts.id, s.podcastId))
    .where(and(inScope(s, scope), publicAppearance(s)))
    .orderBy(s.podcastId, s.profileId, sql`${publishedAt} desc nulls last`, desc(s.createdAt))
    .as("pair_appearance");
}

export interface ProfileAppearance {
  episode: { id: string; slug: string; title: string; imageUrl: string | null; publishedAt: string | null };
  podcast: { id: string; slug: string; name: string; imageUrl: string | null };
  role: SpeakerRole;
  /** A host on someone else's show. */
  guestHost: boolean;
  /** Minutes spoken; null for a credit without a transcript. */
  minutes: number | null;
  /** The other linked people on the episode, hosts first: up to three. */
  with: { name: string; slug: string | null }[];
}

/** The person's public appearances, newest first (undated last), with who else was on; `n` orders them inside a bundle (`s.n`). Map with `toProfileAppearance`. */
export function profileAppearancesQuery(db: Db, { profileId, limit }: { profileId: IdRef; limit: number }) {
  const s = speakers("appearance");
  const publishedAt = sql`coalesce(${s.publishedAt}, ${episodes.datePublished})`;
  const page = db
    .select({ id: sql<string>`${s.id}`.as("ap_id"), at: sql`${publishedAt}`.as("ap_at"), created: sql`${s.createdAt}`.as("ap_created") })
    .from(s)
    .innerJoin(episodes, eq(episodes.id, s.episodeId))
    .where(and(eq(s.profileId, profileId), publicAppearance(s)))
    .orderBy(sql`${publishedAt} desc nulls last`, desc(s.createdAt))
    .limit(Math.max(0, Math.trunc(limit)))
    .as("appearance_page");

  const co = speakers("appearance_with");
  const coPerson = alias(profiles, "appearance_with_person");
  const others = db
    .select({ name: co.name, slug: coPerson.slug })
    .from(co)
    .innerJoin(coPerson, eq(coPerson.id, co.profileId))
    .where(and(eq(co.episodeId, s.episodeId), ne(co.profileId, s.profileId), publicLink(co), or(inArray(co.role, [...APPEARANCE_ROLES]), eq(co.role, "host"))))
    .orderBy(sql`(${co.role} = 'host') desc`, sql`${co.speakingMs} desc nulls last`, co.name)
    .limit(WITH_PER_ROW);

  return db
    .select({
      ...jsonFields({
        episodeId: episodes.id,
        episodeSlug: episodes.slug,
        episodeTitle: episodes.title,
        episodeImage: episodes.imageUrl,
        publishedAt: isoText(publishedAt),
        podcastId: podcasts.id,
        podcastSlug: podcasts.slug,
        podcastName: podcasts.name,
        podcastImage: podcasts.imageUrl,
        role: s.role,
        guestHost: sql<boolean>`${s.role} = 'host'`,
        speakingMs: s.speakingMs,
      }),
      with: jsonRows(others).as("with"),
      n: sql<number>`row_number() over (order by ${page.at} desc nulls last, ${page.created} desc)`.as("n"),
    })
    .from(page)
    .innerJoin(s, eq(s.id, sql`${page.id}`))
    .innerJoin(episodes, eq(episodes.id, s.episodeId))
    .innerJoin(podcasts, eq(podcasts.id, s.podcastId))
    .orderBy(sql`${page.at} desc nulls last`, sql`${page.created} desc`);
}

export function toProfileAppearance(raw: Record<string, unknown>): ProfileAppearance {
  const ms = raw.speakingMs == null ? null : Number(raw.speakingMs);
  return {
    episode: {
      id: raw.episodeId as string,
      slug: raw.episodeSlug as string,
      title: raw.episodeTitle as string,
      imageUrl: (raw.episodeImage as string | null) ?? null,
      publishedAt: (raw.publishedAt as string | null) ?? null,
    },
    podcast: { id: raw.podcastId as string, slug: raw.podcastSlug as string, name: raw.podcastName as string, imageUrl: (raw.podcastImage as string | null) ?? null },
    role: raw.role as SpeakerRole,
    guestHost: raw.guestHost === true,
    minutes: ms == null ? null : Math.round(ms / 60_000),
    with: ((raw.with as { name: string; slug: string | null }[] | null) ?? []).map((w) => ({ name: w.name, slug: w.slug ?? null })),
  };
}

/** The person's newest public appearances (one statement). */
export async function listProfileAppearances(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<ProfileAppearance[]> {
  return (await profileAppearancesQuery(db, { profileId, limit })).map((r) => toProfileAppearance(r as Record<string, unknown>));
}
