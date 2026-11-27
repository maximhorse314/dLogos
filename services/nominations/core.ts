import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import {
  customShareTemplates as templates,
  nominationShares,
  nominationSignatures as ns,
  nominationSponsors as sponsors,
  podcastHosts,
  podcastNominationMetadata as meta,
  podcasts,
  profiles,
} from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonObject, jsonRows, rowColumns, rowOf } from "@/db/bundle";
import type { PledgeStats } from "@/interfaces/pledge";
import { publicPledgeTotalsQuery } from "@/services/pledges/public";
import { nominationFactsColumns, toNominationPage, type NominationFactsRaw } from "@/services/shareCards/resolve";
import type { ResolvedPage } from "@/services/shareCards/types";
import { jsonFlag, nominationPledgeEnabled, PLEDGE_DEFAULT_ON, resolveSectionVisibility } from "./pageShared";
import type { JsonRow, NominationPageCoreBundle, NominationPageQuery } from "./types";

/**
 * THE CORE BUNDLE (entity tier), ONE statement: the nomination page's identity (`get_nomination_page_core`,
 * ported): podcast, nominee, metadata, the nomination, share templates, sponsors, the hero's hosts, the
 * stat counts and the pledge totals, in the RPC's JSON shape. Every part is read with the head (each a
 * small index read) and the page's switches decide after which ones it shows. Null when either slug is
 * unknown. The nomination page reads it beside its og:image facts (`getNominationPageEntity`).
 */
export async function getNominationPageCore(db: Db, query: NominationPageQuery): Promise<NominationPageCoreBundle | null> {
  const [head] = await coreHead(db, query, {});
  return head ? toCoreBundle(head, query) : null;
}

/** What the nomination page's entity tier reads: its core and the page its og:image chain draws from. */
export interface NominationPageEntity {
  core: NominationPageCoreBundle | null;
  /** `services/shareCards` `resolvePage`'s answer for the pair (null when there is none, or it is hidden). */
  og: ResolvedPage | null;
}

/**
 * THE NOMINATION PAGE'S ENTITY TIER, ONE statement: the core (`getNominationPageCore`) with the og:image
 * chain's page facts (`services/shareCards` `nominationFactsColumns`) as columns of its head row, both
 * by the route's slugs and cached in the same tier under the same key. Null parts when either slug is
 * unknown (`resolvePage` is null there too: it needs both rows).
 */
export async function getNominationPageEntity(db: Db, query: NominationPageQuery): Promise<NominationPageEntity> {
  const [head] = await coreHead(db, query, { og: nominationFactsColumns(db, query.podcastSlug, query.nomineeSlug) });
  if (!head) return { core: null, og: null };
  return { core: toCoreBundle(head, query), og: toNominationPage(head.og as unknown as NominationFactsRaw) };
}

/** The core's head row by the route's slugs, with `extra` columns beside it. */
function coreHead<E extends Record<string, SQL | SQL.Aliased | Record<string, SQL | SQL.Aliased>>>(db: Db, query: NominationPageQuery, extra: E) {
  const pair = (podcastId: PgColumn, nomineeId: PgColumn) => and(eq(podcastId, podcasts.id), eq(nomineeId, profiles.id));
  return db
    .select({
      podcast: {
        id: podcasts.id,
        name: podcasts.name,
        slug: podcasts.slug,
        description: podcasts.description,
        image_url: podcasts.imageUrl,
        seo_image_url: podcasts.seoImageUrl,
        updated_at: podcasts.updatedAt,
        host: podcasts.host,
        page_config: podcasts.pageConfig,
        categories: podcasts.categories,
        tags: podcasts.tags,
      },
      nominee: {
        id: profiles.id,
        slug: profiles.slug,
        x_handle: profiles.xHandle,
        first_name: profiles.firstName,
        last_name: profiles.lastName,
        bio: profiles.bio,
        image_url: profiles.imageUrl,
      },
      metaId: meta.id,
      why_this_matters: meta.whyThisMatters,
      hook: meta.hook,
      custom_title: meta.customTitle,
      sources: meta.sources,
      metaPageConfig: meta.pageConfig,
      metaTags: meta.tags,
      pageViews: meta.pageViewsCount,
      pledgeOverride: meta.pledgeEnabled,
      pledgeDefaultOn: PLEDGE_DEFAULT_ON,
      votes: sql<{ n: number; first: string | null }>`(select json_build_object('n', count(*), 'first', min(${ns.createdAt})::text) from ${ns} where ${pair(ns.podcastId, ns.nomineeProfileId)})`,
      shareTemplates: jsonRows<{ row: JsonRow }>(
        db
          .select(rowColumns(jsonObject({ slot: templates.slot, image_url: templates.imageUrl, width: templates.width, height: templates.height, hero_order: templates.carouselPosition }), [asc(templates.slot)]))
          .from(templates)
          .where(and(eq(templates.entityType, "nomination"), eq(templates.podcastId, podcasts.id), eq(templates.profileId, profiles.id))),
        sql`s.n`,
      ),
      sponsors: jsonRows<{ row: JsonRow }>(sponsorsOf(db), sql`s.n`),
      hosts: jsonRows<{ row: JsonRow }>(firstTwoHosts(db), sql`s.n`),
      shares: sql<number>`(select count(distinct ${nominationShares.id})::int from ${nominationShares} where ${pair(nominationShares.podcastId, nominationShares.nomineeProfileId)})`,
      pledgeStats: sql<PledgeStats>`(${publicPledgeTotalsQuery(db, { podcastId: podcasts.id, nomineeProfileId: profiles.id })})`,
      ...extra,
    })
    .from(podcasts)
    .innerJoin(profiles, eq(profiles.slug, query.nomineeSlug))
    .leftJoin(meta, and(eq(meta.podcastId, podcasts.id), eq(meta.nomineeProfileId, profiles.id)))
    .where(eq(podcasts.slug, query.podcastSlug))
    .limit(1);
}

type CoreHead = Awaited<ReturnType<typeof coreHead<Record<never, never>>>>[number];

/** The head row as the RPC's JSON shape, the page's switches applied. */
function toCoreBundle(head: CoreHead, query: NominationPageQuery): NominationPageCoreBundle {
  const sections = resolveSectionVisibility(query.sectionDefaults, head.metaPageConfig);
  const showStats = sections.stats === true;
  // The nomination's own switch, else the show's, else the global default (`nomination_pledge_enabled`).
  const pledgeEnabled = nominationPledgeEnabled(head.pledgeOverride, head.podcast.page_config, head.pledgeDefaultOn);
  const podcastId = head.podcast.id;
  const votesCount = Number(head.votes.n);
  const nominee = head.nominee;
  return {
    podcast: head.podcast,
    nominee,
    nomination:
      votesCount > 0
        ? {
            podcast_id: podcastId,
            x_handle: nominee.x_handle,
            voter_id: null,
            votes_count: votesCount,
            first_vote_at: head.votes.first,
            podcast: null,
            nominee: { ...nominee },
            voter: null,
          }
        : null,
    signature_count: votesCount,
    metadata: head.metaId
      ? {
          why_this_matters: head.why_this_matters,
          hook: head.hook,
          custom_title: head.custom_title,
          sources: head.sources,
          page_config: head.metaPageConfig,
          tags: head.metaTags,
        }
      : null,
    sections,
    share_templates: head.shareTemplates.map(rowOf<JsonRow>),
    sponsors: head.sponsors.map(rowOf<JsonRow>),
    host_profiles: sections.hero_speaker_overlay === true ? head.hosts.map(rowOf<JsonRow>) : [],
    shares_count: showStats ? Number(head.shares) : 0,
    page_views_count: showStats ? Number(head.pageViews ?? 0) : 0,
    pledge_stats: pledgeEnabled ? head.pledgeStats : null,
    pledge_enabled: pledgeEnabled,
    money_flag_gates: { boosted: jsonFlag((head.podcast.page_config as { boost_enabled?: unknown } | null)?.boost_enabled) !== false, pledged: pledgeEnabled },
  };
}

/** The nomination's sponsors (the head row's pair), by sort order (unset last), then oldest. */
function sponsorsOf(db: Db) {
  const order = [sql`${sponsors.sortOrder} asc nulls last`, asc(sponsors.createdAt)];
  const row = jsonObject({
    id: sponsors.id,
    name: sponsors.name,
    logo_url: sponsors.logoUrl,
    link: sponsors.link,
    accent_color: sponsors.accentColor,
    tagline: sponsors.tagline,
    comment: sponsors.comment,
    metadata: sponsors.metadata,
    sort_order: sponsors.sortOrder,
  });
  return db.select(rowColumns(row, order)).from(sponsors).where(and(eq(sponsors.podcastId, podcasts.id), eq(sponsors.nomineeProfileId, profiles.id)));
}

/** The show's first two linked hosts (`podcast_hosts` by position, the head row's show), for the hero overlay. */
function firstTwoHosts(db: Db) {
  const first = db
    .select({ profileId: podcastHosts.profileId, position: podcastHosts.position, createdAt: podcastHosts.createdAt })
    .from(podcastHosts)
    .where(eq(podcastHosts.podcastId, podcasts.id))
    .orderBy(asc(podcastHosts.position), asc(podcastHosts.createdAt))
    .limit(2)
    .as("ph");
  const order = [asc(first.position), asc(first.createdAt)];
  const row = jsonObject({ first_name: profiles.firstName, last_name: profiles.lastName, image_url: profiles.imageUrl, slug: profiles.slug, x_handle: profiles.xHandle });
  return db.select(rowColumns(row, order)).from(first).innerJoin(profiles, eq(profiles.id, first.profileId));
}
