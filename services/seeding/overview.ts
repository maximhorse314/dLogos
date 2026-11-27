import { and, asc, count, desc, eq, exists, gt, isNotNull, isNull, like, max, or, SQL, sql, type AnyColumn } from "drizzle-orm";
import { union, unionAll } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import {
  customShareTemplates,
  episodes,
  nominationCatalysts,
  nominationSignatures,
  nominationSponsors,
  nominationUpdates,
  podcastEmbeddedMedia as media,
  podcastHosts,
  podcastNominationMetadata as metadata,
  podcasts,
  profiles,
  topicComments,
  topics,
} from "@/db/schema";

/**
 * THE SEEDING TRACKER'S PAGE LIST (the port of RPC `get_admin_seeding_overview`, on the query
 * builder: one CTE per seeded section's newest row, a select per page kind, `unionAll` of the kinds
 * asked for, then one filtered, window-counted, sorted page). Read by the product API's
 * `seeding/overview` for the orchestrator. Inputs are clamped as the RPC clamped them; the section
 * flags are the RPC's (keep them in step with `lib/admin/seedingTracker/sections.ts`,
 * docs/features/seeding/playbook.md). Unlike the RPC, people are keyed by profile id and linked by
 * slug, never by handle (the people-identity rule): a nomination page is (show, nominee profile),
 * its custom cards are the hub's `custom_share_templates` slots. Cases are pinned in
 * services/__tests__/pglite/productApi.pglite.ts.
 */

export type SeedingPageType = "podcast" | "nomination" | "speaker";
export const SEEDING_OVERVIEW_TYPES = ["all", "podcast", "nomination", "speaker"] as const;
export const SEEDING_OVERVIEW_SORTS = ["recency_desc", "recency_asc", "seeded_desc", "seeded_asc"] as const;

export interface SeedingOverviewQuery {
  type: (typeof SEEDING_OVERVIEW_TYPES)[number];
  search: string | null;
  limit: number;
  offset: number;
  sort: (typeof SEEDING_OVERVIEW_SORTS)[number];
}

export interface SeedingOverviewRow {
  page_id: string;
  page_type: SeedingPageType;
  name: string;
  subtitle: string;
  image_url: string | null;
  href: string;
  section_flags: Record<string, boolean>;
  sections_seeded: number;
  sections_total: number;
  last_seeded_at: string | null;
  nominations_count: number | null;
}

/** A timestamp as the driver answers it (node-postgres: a string; PGlite: a Date). */
type Ts = string | Date | null;
const iso = (v: Ts): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(v).toISOString());

// ── Fragments the builder has no operator for ───────────────────────────────

const hasText = (column: AnyColumn) => sql<boolean>`(${column} IS NOT NULL AND length(trim(${column})) > 0)`;
const hasItems = (column: AnyColumn) => sql<boolean>`(coalesce(array_length(${column}, 1), 0) > 0)`;
const hasJsonItems = (json: AnyColumn | SQL) => sql<boolean>`(coalesce(jsonb_array_length(${json}), 0) > 0)`;
/** A builder condition as a typed boolean column. */
const flag = (condition: SQL | undefined) => sql<boolean>`(${condition})`;
const fullName = sql<string | null>`nullif(trim(concat_ws(' ', ${profiles.firstName}, ${profiles.lastName})), '')`;
/** A person's shown name: their full name, else their username, else their slug (never blank). */
const displayName = sql<string>`coalesce(${fullName}, ${profiles.username}, ${profiles.slug})::text`;
/** A person's subtitle (display only, and what the search matches): their X handle, else their slug. */
const personSubtitle = sql<string>`coalesce(${profiles.xHandle}, ${profiles.slug})::text`;
const WPAS = "what people are saying";

/**
 * One page kind's row, in the column order every kind shares (a `unionAll` matches by position):
 * its section flags become `section_flags` (jsonb), their sum `sections_seeded`, their count
 * `sections_total`.
 */
function pageRow(page: {
  id: SQL<string>;
  type: SeedingPageType;
  name: SQL<string>;
  subtitle: SQL<string>;
  imageUrl: AnyColumn;
  href: SQL<string>;
  nominations: SQL<number | null>;
  flags: Record<string, SQL<boolean>>;
  lastSeededAt: SQL<Ts>;
}) {
  const flags = Object.entries(page.flags);
  return {
    page_id: page.id.as("page_id"),
    page_type: sql<SeedingPageType>`${page.type}::text`.as("page_type"),
    name: page.name.as("name"),
    subtitle: page.subtitle.as("subtitle"),
    image_url: sql<string | null>`${page.imageUrl}`.as("image_url"),
    href: page.href.as("href"),
    section_flags: sql<Record<string, boolean>>`jsonb_build_object(${sql.join(
      flags.map(([key, value]) => sql`${key}::text, ${value}`),
      sql`, `,
    )})`.as("section_flags"),
    sections_seeded: sql<number>`(${sql.join(
      flags.map(([, value]) => sql`(${value})::int`),
      sql` + `,
    )})`.as("sections_seeded"),
    sections_total: sql<number>`${flags.length}::int`.as("sections_total"),
    last_seeded_at: page.lastSeededAt.as("last_seeded_at"),
    nominations_count: page.nominations.as("nominations_count"),
  };
}

/** The page query itself (exported for its PGlite test, which reads the SQL it renders). */
export function seedingOverviewQuery(db: Db, input: SeedingOverviewQuery) {
  const pattern = input.search && input.search.trim() ? `%${input.search.trim().toLowerCase()}%` : null;
  const limit = Math.max(1, Math.min(100, Math.trunc(input.limit)));
  const offset = Math.max(0, Math.trunc(input.offset));

  // Every computed CTE column has an alias unique across the whole query: Drizzle writes a CTE's
  // computed column as its bare alias (`"ts"`, not `"cte"."ts"`), so two CTEs joined in one select
  // must never share one (a table column keeps its qualifier).

  // ── Podcast pages: shows with more than one signature ──
  const tracked = db.$with("tracked_podcast_ids").as(
    db
      .select({ podcast_id: nominationSignatures.podcastId, nominations_count: sql<number>`count(*)::int`.as("nominations_count") })
      .from(nominationSignatures)
      .where(isNotNull(nominationSignatures.podcastId))
      .groupBy(nominationSignatures.podcastId)
      .having(gt(count(), 1)),
  );
  const podcastMedia = (name: string, assetType: "media" | "link") =>
    db.$with(name).as(
      db
        .select({ podcast_id: media.podcastId, ts: max(media.createdAt).as(`${name}_max`) })
        .from(media)
        .where(and(eq(media.showOnPodcast, true), eq(media.assetType, assetType), isNotNull(media.podcastId)))
        .groupBy(media.podcastId),
    );
  const clips = podcastMedia("podcast_clip_ts", "media");
  const links = podcastMedia("podcast_link_ts", "link");
  // Podcast-level AI topics (no nominee: speaker_profile_id NULL).
  const podcastTopics = db.$with("podcast_topics_ts").as(
    db
      .select({ podcast_id: topics.podcastId, ts: max(topics.createdAt).as("podcast_topics_max") })
      .from(topics)
      .where(and(isNotNull(topics.podcastId), eq(topics.source, "ai"), isNull(topics.speakerProfileId)))
      .groupBy(topics.podcastId),
  );
  // "ANY episode of this show is classified"; updated_at is the seeding time (date_published is the air date).
  const episodeTaxonomy = db.$with("podcast_episode_tax_ts").as(
    db
      .select({ podcast_id: episodes.podcastId, ts: max(episodes.updatedAt).as("podcast_episode_tax_max") })
      .from(episodes)
      .where(and(isNotNull(episodes.podcastId), hasItems(episodes.categories)))
      .groupBy(episodes.podcastId),
  );

  const pf = {
    description: hasText(podcasts.description),
    categories: hasItems(podcasts.categories),
    hosts: flag(exists(db.select({ one: sql`1` }).from(podcastHosts).where(eq(podcastHosts.podcastId, podcasts.id)))),
    social_links: hasJsonItems(podcasts.socialLinks),
    similar_pods: hasJsonItems(sql`${podcasts.pageConfig}->'similar_pods'`),
    topics_questions: flag(isNotNull(podcastTopics.ts)),
    episode_taxonomy: flag(isNotNull(episodeTaxonomy.ts)),
    featured_episode: flag(
      or(
        hasJsonItems(sql`${podcasts.pageConfig}->'featured_episode_guids'`),
        exists(db.select({ one: sql`1` }).from(episodes).where(and(eq(episodes.podcastId, podcasts.id), eq(episodes.isFeaturedOnPod, true)))),
      ),
    ),
    latest_episode: flag(isNotNull(podcasts.newestEpisodePubAt)),
    clips: flag(isNotNull(clips.ts)),
    deep_dives: flag(isNotNull(links.ts)),
  };
  const podcastPages = db
    .select(
      pageRow({
        id: sql<string>`${podcasts.id}`,
        type: "podcast",
        name: sql<string>`${podcasts.name}`,
        subtitle: sql<string>`coalesce(${podcasts.slug}, '')::text`,
        imageUrl: podcasts.imageUrl,
        href: sql<string>`('/podcasts/' || ${podcasts.slug})::text`,
        nominations: sql<number | null>`${tracked.nominations_count}`,
        flags: pf,
        lastSeededAt: sql<Ts>`greatest(
          case when ${or(pf.description, pf.categories, pf.hosts, pf.social_links, pf.similar_pods, pf.featured_episode)} then ${podcasts.updatedAt} end,
          ${clips.ts}, ${links.ts}, ${podcastTopics.ts}, ${episodeTaxonomy.ts}
        )`,
      }),
    )
    .from(podcasts)
    .innerJoin(tracked, eq(tracked.podcast_id, podcasts.id))
    .leftJoin(clips, eq(clips.podcast_id, podcasts.id))
    .leftJoin(links, eq(links.podcast_id, podcasts.id))
    .leftJoin(podcastTopics, eq(podcastTopics.podcast_id, podcasts.id))
    .leftJoin(episodeTaxonomy, eq(episodeTaxonomy.podcast_id, podcasts.id));

  // ── Nomination pages: every (show, nominee profile) any nomination section names ──
  const keyOf = (podcastId: AnyColumn, profileId: AnyColumn) => ({
    podcast_id: sql<string>`${podcastId}`.as("nk_podcast_id"),
    profile_id: sql<string>`${profileId}`.as("nk_profile_id"),
  });
  const nominationKeys = db.$with("nomination_keys").as(
    union(
      db.select(keyOf(metadata.podcastId, metadata.nomineeProfileId)).from(metadata),
      db.select(keyOf(topics.podcastId, topics.speakerProfileId)).from(topics).where(and(isNotNull(topics.podcastId), isNotNull(topics.speakerProfileId))),
      db.select(keyOf(nominationUpdates.podcastId, nominationUpdates.nomineeProfileId)).from(nominationUpdates),
      db.select(keyOf(nominationCatalysts.podcastId, nominationCatalysts.nomineeProfileId)).from(nominationCatalysts),
      db.select(keyOf(media.podcastId, media.nomineeProfileId)).from(media).where(and(eq(media.showOnNomination, true), isNotNull(media.podcastId), isNotNull(media.nomineeProfileId))),
    ),
  );
  const whyThisMatters = db.$with("nomination_wtm").as(
    db
      .select({
        podcast_id: metadata.podcastId,
        profile_id: metadata.nomineeProfileId,
        has_wtm: sql<boolean>`bool_or(${hasText(metadata.whyThisMatters)})`.as("has_wtm"),
        has_tags: sql<boolean>`bool_or(${hasItems(metadata.tags)})`.as("has_tags"),
        ts: max(metadata.updatedAt).as("wtm_max"),
      })
      .from(metadata)
      .groupBy(metadata.podcastId, metadata.nomineeProfileId),
  );
  const nominationTopics = db.$with("nomination_topics_ts").as(
    db
      .select({ podcast_id: topics.podcastId, profile_id: topics.speakerProfileId, ts: max(topics.createdAt).as("topics_max") })
      .from(topics)
      .where(and(isNotNull(topics.podcastId), isNotNull(topics.speakerProfileId), sql<boolean>`lower(trim(coalesce(${topics.title}, ''))) <> ${WPAS}`))
      .groupBy(topics.podcastId, topics.speakerProfileId),
  );
  const nominationComments = db.$with("nomination_comments_ts").as(
    db
      .select({ podcast_id: topics.podcastId, profile_id: topics.speakerProfileId, ts: max(topicComments.createdAt).as("comments_max") })
      .from(topicComments)
      .innerJoin(topics, eq(topics.id, topicComments.topicId))
      .where(and(isNotNull(topics.podcastId), isNotNull(topics.speakerProfileId)))
      .groupBy(topics.podcastId, topics.speakerProfileId),
  );
  // What people are saying: the WPAS topic's comments and the nomination's embedded posts, newest of both.
  const wpasSources = db.$with("nomination_wpas_src").as(
    unionAll(
      db
        .select({ podcast_id: sql<string>`${topics.podcastId}`.as("wpas_podcast_id"), profile_id: sql<string>`${topics.speakerProfileId}`.as("wpas_profile_id"), ts: sql<Ts>`${topicComments.createdAt}`.as("wpas_at") })
        .from(topicComments)
        .innerJoin(topics, eq(topics.id, topicComments.topicId))
        .where(and(isNotNull(topics.podcastId), isNotNull(topics.speakerProfileId), sql<boolean>`lower(trim(${topics.title})) = ${WPAS}`)),
      db
        .select({ podcast_id: sql<string>`${media.podcastId}`.as("wpas_podcast_id"), profile_id: sql<string>`${media.nomineeProfileId}`.as("wpas_profile_id"), ts: sql<Ts>`${media.createdAt}`.as("wpas_at") })
        .from(media)
        .where(and(eq(media.showOnNomination, true), isNotNull(media.podcastId), isNotNull(media.nomineeProfileId))),
    ),
  );
  const wpas = db.$with("nomination_wpas_ts").as(
    db
      .select({ podcast_id: wpasSources.podcast_id, profile_id: wpasSources.profile_id, ts: max(wpasSources.ts).as("wpas_max") })
      .from(wpasSources)
      .groupBy(wpasSources.podcast_id, wpasSources.profile_id),
  );
  const newestPerPair = (name: string, table: typeof nominationUpdates | typeof nominationCatalysts | typeof nominationSponsors) =>
    db.$with(name).as(
      db
        .select({ podcast_id: table.podcastId, profile_id: table.nomineeProfileId, ts: max(table.createdAt).as(`${name}_max`) })
        .from(table)
        .groupBy(table.podcastId, table.nomineeProfileId),
    );
  const updates = newestPerPair("nomination_updates_ts", nominationUpdates);
  const catalysts = newestPerPair("nomination_catalysts_ts", nominationCatalysts);
  const sponsors = newestPerPair("nom_sponsor_ts", nominationSponsors);
  // The page's custom cards: the hub's slots (`custom_share_templates`, entity "nomination").
  const customShares = db.$with("nom_custom_share_ts").as(
    db
      .select({ podcast_id: customShareTemplates.podcastId, profile_id: customShareTemplates.profileId, ts: max(customShareTemplates.createdAt).as("nom_custom_share_max") })
      .from(customShareTemplates)
      .where(eq(customShareTemplates.entityType, "nomination"))
      .groupBy(customShareTemplates.podcastId, customShareTemplates.profileId),
  );
  type PairColumn = SQL.Aliased<string> | AnyColumn;
  const sameAs = (column: PairColumn, key: SQL.Aliased<string>) => (column instanceof SQL.Aliased ? eq(column, key) : eq(column, key));
  const samePair = ({ podcast_id, profile_id }: { podcast_id: PairColumn; profile_id: PairColumn }) =>
    and(sameAs(podcast_id, nominationKeys.podcast_id), sameAs(profile_id, nominationKeys.profile_id));

  const nf = {
    why_this_matters: sql<boolean>`coalesce(${whyThisMatters.has_wtm}, false)`,
    tags: sql<boolean>`coalesce(${whyThisMatters.has_tags}, false)`,
    topics: flag(isNotNull(nominationTopics.ts)),
    comments: flag(isNotNull(nominationComments.ts)),
    what_people_are_saying: flag(isNotNull(wpas.ts)),
    updates: flag(isNotNull(updates.ts)),
    catalysts: flag(isNotNull(catalysts.ts)),
    custom_share_templates: flag(isNotNull(customShares.ts)),
    sponsor: flag(isNotNull(sponsors.ts)),
  };
  /**
   * OUTSIDE CONTRACT (the orchestrator, through `product/seeding/overview`): a nomination page's
   * `page_id` is EXACTLY the retired RPC's, `md5(podcast_id::text || '::' || lower(replace(x_handle,
   * '@', '')))::uuid`, from the nominee's X handle. Only the response is derived from the handle;
   * the page itself is keyed by (show, nominee profile). A nominee with no X handle had no page in
   * the RPC (its keys required a handle), so no legacy id exists: theirs is the same formula over
   * the profile id, which never collides with another nominee's. Allowed in the people-identity
   * audit; moving it to profile id needs an orchestrator change (docs/tech-debt.md [S3]).
   */
  const legacyNominationPageId = sql<string>`(case
    when ${profiles.xHandle} is not null then md5(${nominationKeys.podcast_id}::text || '::' || lower(replace(${profiles.xHandle}, '@', '')))::uuid
    else md5(${nominationKeys.podcast_id}::text || '::' || ${nominationKeys.profile_id}::text)::uuid
  end)`;
  const nominationPages = db
    .select(
      pageRow({
        id: legacyNominationPageId,
        type: "nomination",
        name: sql<string>`(${podcasts.name} || ' x ' || ${displayName})::text`,
        subtitle: personSubtitle,
        imageUrl: profiles.imageUrl,
        href: sql<string>`('/podcasts/' || ${podcasts.slug} || '/guests/' || ${profiles.slug})::text`,
        nominations: sql<number | null>`NULL::int`,
        flags: nf,
        lastSeededAt: sql<Ts>`greatest(
          case when ${nf.why_this_matters} then ${whyThisMatters.ts} end,
          ${nominationTopics.ts}, ${nominationComments.ts}, ${wpas.ts}, ${updates.ts}, ${catalysts.ts}, ${customShares.ts}, ${sponsors.ts}
        )`,
      }),
    )
    .from(nominationKeys)
    .innerJoin(podcasts, eq(podcasts.id, nominationKeys.podcast_id))
    .innerJoin(profiles, eq(profiles.id, nominationKeys.profile_id))
    .leftJoin(whyThisMatters, samePair(whyThisMatters))
    .leftJoin(nominationTopics, samePair(nominationTopics))
    .leftJoin(nominationComments, samePair(nominationComments))
    .leftJoin(wpas, samePair(wpas))
    .leftJoin(updates, samePair(updates))
    .leftJoin(catalysts, samePair(catalysts))
    .leftJoin(customShares, samePair(customShares))
    .leftJoin(sponsors, samePair(sponsors));

  // ── Speaker pages: profiles with any seeded section ──
  const speakerMedia = db.$with("speaker_media_ts").as(
    db
      .select({ profile_id: media.nomineeProfileId, ts: max(media.createdAt).as("speaker_media_max") })
      .from(media)
      .where(and(eq(media.showOnSpeaker, true), isNotNull(media.nomineeProfileId)))
      .groupBy(media.nomineeProfileId),
  );
  const sf = {
    bio: hasText(profiles.bio),
    categories: hasItems(profiles.categories),
    socials: hasJsonItems(profiles.socialLinks),
    embedded_media: flag(isNotNull(speakerMedia.ts)),
  };
  const speakerPages = db
    .select(
      pageRow({
        id: sql<string>`${profiles.id}`,
        type: "speaker",
        name: displayName,
        subtitle: personSubtitle,
        imageUrl: profiles.imageUrl,
        href: sql<string>`('/profiles/' || ${profiles.slug})::text`,
        nominations: sql<number | null>`NULL::int`,
        flags: sf,
        lastSeededAt: sql<Ts>`greatest(case when ${or(sf.bio, sf.categories, sf.socials)} then ${profiles.updatedAt} end, ${speakerMedia.ts})`,
      }),
    )
    .from(profiles)
    .leftJoin(speakerMedia, eq(speakerMedia.profile_id, profiles.id))
    .where(or(sf.bio, sf.categories, sf.socials, isNotNull(speakerMedia.ts)));

  // ── The kinds asked for, filtered, counted, sorted, one page ──
  const kinds = { podcast: podcastPages, nomination: nominationPages, speaker: speakerPages };
  const pages = db.$with("all_rows").as(input.type === "all" ? unionAll(podcastPages, nominationPages, speakerPages) : kinds[input.type]);
  const order = {
    recency_desc: desc(pages.last_seeded_at),
    recency_asc: asc(pages.last_seeded_at),
    seeded_desc: desc(pages.sections_seeded),
    seeded_asc: asc(pages.sections_seeded),
  }[input.sort];

  return db
    .with(tracked, clips, links, podcastTopics, episodeTaxonomy, nominationKeys, whyThisMatters, nominationTopics, nominationComments, wpasSources, wpas, updates, catalysts, customShares, sponsors, speakerMedia, pages)
    .select({
      page_id: pages.page_id,
      page_type: pages.page_type,
      name: pages.name,
      subtitle: pages.subtitle,
      image_url: pages.image_url,
      href: pages.href,
      section_flags: pages.section_flags,
      sections_seeded: pages.sections_seeded,
      sections_total: pages.sections_total,
      last_seeded_at: pages.last_seeded_at,
      nominations_count: pages.nominations_count,
      total_count: sql<number | string>`count(*) over ()`,
    })
    .from(pages)
    .where(
      and(
        gt(pages.sections_seeded, 0),
        isNotNull(pages.last_seeded_at),
        pattern ? or(like(sql`lower(${pages.name})`, pattern), like(sql`lower(${pages.subtitle})`, pattern)) : undefined,
      ),
    )
    .orderBy(order, asc(pages.page_type), asc(pages.name))
    .limit(limit)
    .offset(offset);
}

export async function seedingOverview(db: Db, input: SeedingOverviewQuery): Promise<{ rows: SeedingOverviewRow[]; total: number }> {
  const raw = await seedingOverviewQuery(db, input);
  return {
    rows: raw.map(({ total_count: _total, ...r }) => ({
      ...r,
      section_flags: r.section_flags ?? {},
      sections_seeded: Number(r.sections_seeded ?? 0),
      sections_total: Number(r.sections_total ?? 0),
      nominations_count: r.nominations_count == null ? null : Number(r.nominations_count),
      last_seeded_at: iso(r.last_seeded_at),
    })),
    total: raw.length > 0 ? Number(raw[0].total_count ?? 0) : 0,
  };
}
