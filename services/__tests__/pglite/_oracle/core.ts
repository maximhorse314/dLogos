// FROZEN ORACLE (2026-10-20): the pre-builder implementation, kept only so the parity test
// (nominationBundles.pglite.ts) proves the builders return the same bytes. Never import it from app code.
import { and, asc, count, countDistinct, eq, min, sql } from "drizzle-orm";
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
import { nominationPledgeEnabled, PLEDGE_DEFAULT_ON, resolveSectionVisibility } from "@/services/nominations/pageShared";
import type { NominationPageQuery } from "@/services/nominations/types";
import type { FrozenPledgeReads, NominationPageCoreBundle } from "./types";

/**
 * The nomination page's identity (`get_nomination_page_core`, ported): podcast, nominee,
 * metadata, the nomination, share templates, sponsors, the hero's hosts, the stat counts and the
 * pledge totals, in the RPC's JSON shape. Null when either slug is unknown. One lookup
 * for the slugs, then every slice in parallel; the pledge totals come from the frozen read.
 */
export async function getNominationPageCore(
  db: Db,
  query: NominationPageQuery,
  frozen: Pick<FrozenPledgeReads, "pledgeStats">,
): Promise<NominationPageCoreBundle | null> {
  const [head] = await db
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
    })
    .from(podcasts)
    .innerJoin(profiles, eq(profiles.slug, query.nomineeSlug))
    .leftJoin(meta, and(eq(meta.podcastId, podcasts.id), eq(meta.nomineeProfileId, profiles.id)))
    .where(eq(podcasts.slug, query.podcastSlug))
    .limit(1);
  if (!head) return null;

  const podcastId = head.podcast.id;
  const nomineeId = head.nominee.id;
  const subject = { podcastId, nomineeProfileId: nomineeId };
  const sections = resolveSectionVisibility(query.sectionDefaults, head.metaPageConfig);
  const showStats = sections.stats === true;
  // The nomination's own switch, else the show's, else the global default (`nomination_pledge_enabled`).
  const pledgeEnabled = nominationPledgeEnabled(head.pledgeOverride, head.podcast.page_config, head.pledgeDefaultOn);

  const [votes, shareTemplates, sponsorRows, hostProfiles, shares, pledgeStats] = await Promise.all([
    db
      .select({ n: count(), first: min(ns.createdAt) })
      .from(ns)
      .where(and(eq(ns.podcastId, podcastId), eq(ns.nomineeProfileId, nomineeId))),
    db
      .select({
        slot: templates.slot,
        image_url: templates.imageUrl,
        width: templates.width,
        height: templates.height,
        hero_order: templates.carouselPosition,
      })
      .from(templates)
      .where(and(eq(templates.entityType, "nomination"), eq(templates.podcastId, podcastId), eq(templates.profileId, nomineeId)))
      .orderBy(asc(templates.slot)),
    db
      .select({
        id: sponsors.id,
        name: sponsors.name,
        logo_url: sponsors.logoUrl,
        link: sponsors.link,
        accent_color: sponsors.accentColor,
        tagline: sponsors.tagline,
        comment: sponsors.comment,
        metadata: sponsors.metadata,
        sort_order: sponsors.sortOrder,
      })
      .from(sponsors)
      .where(and(eq(sponsors.podcastId, podcastId), eq(sponsors.nomineeProfileId, nomineeId)))
      .orderBy(sql`${sponsors.sortOrder} asc nulls last`, asc(sponsors.createdAt)),
    sections.hero_speaker_overlay === true ? firstTwoHosts(db, podcastId) : [],
    showStats
      ? db
          .select({ n: countDistinct(nominationShares.id) })
          .from(nominationShares)
          .where(and(eq(nominationShares.podcastId, podcastId), eq(nominationShares.nomineeProfileId, nomineeId)))
      : [],
    pledgeEnabled ? frozen.pledgeStats(subject) : null,
  ]);

  const votesCount = Number(votes[0]?.n ?? 0);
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
            first_vote_at: votes[0]?.first ?? null,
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
    share_templates: shareTemplates,
    sponsors: sponsorRows,
    host_profiles: hostProfiles,
    shares_count: Number(shares[0]?.n ?? 0),
    page_views_count: showStats ? Number(head.pageViews ?? 0) : 0,
    pledge_stats: pledgeStats,
    pledge_enabled: pledgeEnabled,
  };
}

/** The show's first two linked hosts (`podcast_hosts` by position), for the hero overlay. */
async function firstTwoHosts(db: Db, podcastId: string) {
  const first = db
    .select({ profileId: podcastHosts.profileId, position: podcastHosts.position, createdAt: podcastHosts.createdAt })
    .from(podcastHosts)
    .where(eq(podcastHosts.podcastId, podcastId))
    .orderBy(asc(podcastHosts.position), asc(podcastHosts.createdAt))
    .limit(2)
    .as("ph");
  return db
    .select({
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      image_url: profiles.imageUrl,
      slug: profiles.slug,
      x_handle: profiles.xHandle,
    })
    .from(first)
    .innerJoin(profiles, eq(profiles.id, first.profileId))
    .orderBy(asc(first.position), asc(first.createdAt));
}
