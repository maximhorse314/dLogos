// FROZEN ORACLE (2026-10-21): the podcast gate as read before its builder (services/podcasts/gate.ts at c5fd003dc), and
// the og chain's podcast page facts (services/shareCards/resolve.ts resolvePage, podcast case). See podcastEntity.pglite.ts.
import { asc, eq } from "drizzle-orm";
import { podcastHosts, podcasts } from "@/db/schema";
import { hostDisplayName } from "@/lib/podcast/hosts";
import type { Db } from "@/db/client";
import type { PodcastGate, PodcastSlugQuery } from "@/services/podcasts/types";

/**
 * The podcast behind a slug with its hosts, in one round trip. null is a genuine 404: no
 * row, or a row with no name (what the Pages route 404s on too). Only rendered columns are
 * selected; the role bypasses RLS, so the projection is the guard.
 */
export async function getPodcastGate(db: Db, { slug }: PodcastSlugQuery): Promise<PodcastGate | null> {
  const row = await db.query.podcasts.findFirst({
    where: eq(podcasts.slug, slug),
    columns: {
      id: true,
      name: true,
      slug: true,
      description: true,
      heroTitle: true,
      heroDescription: true,
      imageUrl: true,
      seoImageUrl: true,
      categories: true,
      tags: true,
      host: true,
      socialLinks: true,
      pageConfig: true,
      feedUrl: true,
      updatedAt: true,
      author: true,
    },
    with: {
      podcastHosts: {
        columns: { id: true, position: true, profileId: true },
        orderBy: [asc(podcastHosts.position), asc(podcastHosts.createdAt)],
        with: { profile: { columns: { slug: true, firstName: true, lastName: true, xHandle: true, imageUrl: true } } },
      },
    },
  });

  if (!row?.name) return null;
  const author = row.author as { name?: unknown } | null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    hero_title: row.heroTitle,
    hero_description: row.heroDescription,
    image_url: row.imageUrl,
    seo_image_url: row.seoImageUrl,
    categories: row.categories,
    tags: row.tags,
    host: row.host,
    social_links: row.socialLinks as PodcastGate["social_links"],
    page_config: row.pageConfig as PodcastGate["page_config"],
    feed_url: row.feedUrl,
    updated_at: row.updatedAt,
    author: typeof author?.name === "string" ? { name: author.name } : null,
    hosts: row.podcastHosts.flatMap((h) =>
      h.profile?.slug
        ? [
            {
              id: h.id,
              profile_id: h.profileId,
              position: h.position,
              name: hostDisplayName({ first_name: h.profile.firstName, last_name: h.profile.lastName, slug: h.profile.slug }),
              slug: h.profile.slug,
              x_handle: h.profile.xHandle || null,
              image_url: h.profile.imageUrl || null,
            },
          ]
        : [],
    ),
  };
}

// ─── The og chain's podcast page facts, as `resolvePage` read them (two statements) ───

import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import { SITE_LABEL } from "@/lib/share-templates/shared/copy";
import { getShareCardCta } from "@/services/appConfig/shareCardCta";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import type { ResolvedPage } from "@/services/shareCards/types";

export async function resolvePodcastPage(db: Db, slugIn: string): Promise<ResolvedPage | null> {
  const [row] = await db
    .select({ id: podcasts.id, slug: podcasts.slug, name: podcasts.name, imageUrl: podcasts.imageUrl, pageConfig: podcasts.pageConfig })
    .from(podcasts)
    .where(eq(podcasts.slug, slugIn.trim().toLowerCase()))
    .limit(1);
  const podcast = row?.slug ? { ...row, name: row.name ?? row.slug } : null;
  if (!podcast) return null;
  const ctaConfig = await getShareCardCta(db);
  const raw = overridesFromPageConfig(podcast.pageConfig);
  const parsed = raw ? ShareOverridesSchema.safeParse(raw) : null;
  const { pageConfig: _pageConfig, ...rest } = podcast;
  return {
    ref: { page: "podcast", ids: { podcast: podcast.slug } },
    podcast: rest,
    person: null,
    overrides: parsed?.success ? (parsed.data as ShareOverrides) : null,
    siteLabel: `${SITE_LABEL}/podcasts/${podcast.slug}`,
    customTitle: null,
    ctaConfig,
    episode: null,
    poll: null,
  };
}
