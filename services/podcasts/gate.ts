import { asc, eq, sql, type SQL } from "drizzle-orm";
import { podcastHosts, podcasts, profiles } from "@/db/schema";
import { hostDisplayName } from "@/lib/podcast/hosts";
import type { Db } from "@/db/client";
import { jsonFields, jsonOne, jsonRows, runBundle } from "@/db/bundle";
import { podcastFactsColumns, toPodcastPage, type PodcastFactsRaw } from "@/services/shareCards/resolve";
import type { ResolvedPage } from "@/services/shareCards/types";
import type { PodcastGate, PodcastSlugQuery } from "./types";

/**
 * THE GATE (builder, bundle column `gate`): the podcast behind a slug with its hosts, one row. Only
 * rendered columns are selected; the role bypasses RLS, so the projection is the guard. Map with
 * `toPodcastGate`: null is a genuine 404 (no row, or a row with no name, what the Pages route 404s
 * on too).
 */
export function podcastGateColumn(db: Db, slug: string): SQL {
  const hosts = db
    .select(
      jsonFields({
        id: podcastHosts.id,
        position: podcastHosts.position,
        profileId: podcastHosts.profileId,
        createdAt: podcastHosts.createdAt,
        slug: profiles.slug,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        xHandle: profiles.xHandle,
        imageUrl: profiles.imageUrl,
      }),
    )
    .from(podcastHosts)
    .leftJoin(profiles, eq(profiles.id, podcastHosts.profileId))
    .where(eq(podcastHosts.podcastId, podcasts.id))
    .orderBy(asc(podcastHosts.position), asc(podcastHosts.createdAt));
  return jsonOne(
    db
      .select({
        ...jsonFields({
          id: podcasts.id,
          name: podcasts.name,
          slug: podcasts.slug,
          description: podcasts.description,
          heroTitle: podcasts.heroTitle,
          heroDescription: podcasts.heroDescription,
          imageUrl: podcasts.imageUrl,
          seoImageUrl: podcasts.seoImageUrl,
          categories: podcasts.categories,
          tags: podcasts.tags,
          host: podcasts.host,
          socialLinks: podcasts.socialLinks,
          pageConfig: podcasts.pageConfig,
          feedUrl: podcasts.feedUrl,
          updatedAt: podcasts.updatedAt,
          author: podcasts.author,
        }),
        hosts: jsonRows(hosts, sql`s."position", s."createdAt"`).as("hosts"),
      })
      .from(podcasts)
      .where(eq(podcasts.slug, slug))
      .limit(1),
  );
}

type RawHost = { id: string; position: number; profileId: string; slug: string | null; firstName: string | null; lastName: string | null; xHandle: string | null; imageUrl: string | null };
type RawGate = Record<string, unknown> & { hosts: RawHost[] };

export function toPodcastGate(raw: RawGate | null): PodcastGate | null {
  if (!raw?.name) return null;
  const author = raw.author as { name?: unknown } | null;
  return {
    id: raw.id as string,
    name: raw.name as string,
    slug: raw.slug as string,
    description: raw.description as string | null,
    hero_title: raw.heroTitle as string | null,
    hero_description: raw.heroDescription as string | null,
    image_url: raw.imageUrl as string | null,
    seo_image_url: raw.seoImageUrl as string | null,
    categories: raw.categories as string[] | null,
    tags: raw.tags as string[] | null,
    host: raw.host as string | null,
    social_links: raw.socialLinks as PodcastGate["social_links"],
    page_config: raw.pageConfig as PodcastGate["page_config"],
    feed_url: raw.feedUrl as string | null,
    updated_at: raw.updatedAt as string,
    author: typeof author?.name === "string" ? { name: author.name } : null,
    hosts: (raw.hosts ?? []).flatMap((h) =>
      h.slug
        ? [
            {
              id: h.id,
              profile_id: h.profileId,
              position: h.position,
              name: hostDisplayName({ first_name: h.firstName, last_name: h.lastName, slug: h.slug }),
              slug: h.slug,
              x_handle: h.xHandle || null,
              image_url: h.imageUrl || null,
            },
          ]
        : [],
    ),
  };
}

/** The podcast behind a slug with its hosts (`podcastGateColumn`): one statement. */
export async function getPodcastGate(db: Db, { slug }: PodcastSlugQuery): Promise<PodcastGate | null> {
  const row = await runBundle(db, { gate: podcastGateColumn(db, slug) });
  return toPodcastGate(row.gate as RawGate | null);
}

/** The podcast page's entity: the gate and the og chain's page facts. */
export interface PodcastPageEntity {
  gate: PodcastGate | null;
  ogPage: ResolvedPage | null;
}

/**
 * THE PODCAST PAGE'S ENTITY STATEMENT (entity tier, by the route's slug): the gate (the hero, the nav,
 * the head, the 404) and the og:image chain's page facts (`podcastFactsColumns`: the show's row and the
 * site-wide CTA config), one statement: they share a tier and a key and land together.
 */
export async function getPodcastPageEntity(db: Db, { slug }: PodcastSlugQuery): Promise<PodcastPageEntity> {
  const row = (await runBundle(db, { gate: podcastGateColumn(db, slug), ...podcastFactsColumns(db, slug) })) as Record<string, unknown>;
  return { gate: toPodcastGate(row.gate as RawGate | null), ogPage: toPodcastPage(row as unknown as PodcastFactsRaw) };
}
