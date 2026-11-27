import { cache } from "react";
import { cacheLife } from "next/cache";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { MISS_LIFE, nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { callService } from "@/lib/services/callService";
import { getPodcastGate, getPodcastPageBundle, getPodcastPageEntity } from "@/services/podcasts";
import type { ResolvedPage } from "@/services/shareCards/types";
import { transformDbToPodcast } from "@/utils/utils";
import type { Podcast } from "@/interfaces/podcast";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import { timedQuery } from "./timing";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * SERVER-ONLY LOADERS for the podcast page's App Router route. Every loader is
 * `cache()`-wrapped and takes primitives only.
 *
 * ## The gate is the podcast
 *
 * The 404 decision, the `<head>` and the whole above-the-fold hero need one
 * thing: the podcast row. So the gate is ONE indexed read of `podcasts` by
 * slug, selecting the columns the page renders, and it doubles as the page's
 * entity (entity tier, `"use cache"`). Nothing above the fold waits on anything else.
 *
 * `get_podcast_page_bundle` — the Pages route's single read, ported to
 * `services/podcasts` `getPodcastPageBundle` — is NOT on the critical path.
 * Measured 2026-09-24 against staging: 1.0–2.7 s for the JRE page (plpgsql
 * runs its sections serially, so it costs their sum), against one RTT for the
 * gate. The bundle is only the fallback authority when the gate's read fails.
 *
 * ## Failure posture
 *
 * `missing` (the read ran, found no row or a row with no name — exactly what
 * makes the Pages route 404) is the only 404. A failed read is `unavailable`
 * and decides nothing: `loadPodcast` falls back to the bundle. Every catch lets
 * Next's own errors through first (`rethrowNextErrors`, docs/playbooks/caching.md §1).
 */

export type PodcastGateResult =
  | { kind: "ok"; podcast: Podcast }
  | { kind: "missing" }
  | { kind: "unavailable" };

/** The same shape the Pages route's loader produces: `transformDbToPodcast` +
 *  the artwork through the image proxy. */
export function toPodcast(row: Record<string, unknown>): Podcast {
  const author = row.author as { name?: string } | null | undefined;
  const podcast = transformDbToPodcast({ ...row, author: author?.name ? { name: author.name } : {} }, true);
  return { ...podcast, image_url: imageUrlOr(podcast.image_url) };
}

export const loadPodcastGate = cache(async (slug: string): Promise<PodcastGateResult> => {
  try {
    const read = await timedQuery("gate:podcast", loadEntity(slug), { slug });
    if (!read) return { kind: "unavailable" };
    return read.row ? { kind: "ok", podcast: toPodcast(read.row) } : { kind: "missing" };
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[podcast] gate failed — deferring to the bundle", { slug, error });
    return { kind: "unavailable" };
  }
});

/**
 * The page's entity statement, cached in the entity tier (`services/podcasts` `getPodcastPageEntity`):
 * the gate's row (`row: null` for a miss) and the og chain's page facts, one read by the route's slug.
 * A miss is held briefly (`MISS_LIFE`); a failed read is `null`, held seconds (`nullOnFailure`).
 */
async function entityCached(slug: string): Promise<{ row: Record<string, unknown> | null; ogPage: ResolvedPage | null } | null> {
  "use cache";
  const read = await nullOnFailure(
    "entity",
    async () => {
      const { data } = await callService(getPodcastPageEntity, { slug });
      return { row: data.gate ? { ...data.gate } : null, ogPage: data.ogPage };
    },
    { page: "podcast", slug },
  );
  if (read?.row) cacheLife("entity");
  else if (read) cacheLife(MISS_LIFE);
  else cacheLife("seconds");
  return read;
}

/** The entity statement once per request: the gate and the og facts both read this promise (two cached-body calls are two statements). */
const loadEntity = cache((slug: string) => entityCached(slug));

/** The entity statement alone: the page's wave 1 (`firstWave.ts`), which the rest of its reads start after. */
export const loadPodcastEntity = loadEntity;

/** The og chain's page facts from the entity statement; `undefined` when it failed (the chain then reads them itself). */
export const loadOgPage = cache(async (slug: string): Promise<ResolvedPage | null | undefined> => {
  const read = await loadEntity(slug).catch(() => null);
  return read ? read.ogPage : undefined;
});

/** The gate's row, uncached (`null` for a miss; throws on failure): the saved event pages' pick. */
export function readPodcastGate(slug: string): Promise<Record<string, unknown> | null> {
  return gateViaService(slug);
}

async function gateViaService(slug: string): Promise<Record<string, unknown> | null> {
  const { data } = await callService(getPodcastGate, { slug });
  return data ? { ...data } : null;
}

/** The authority when the gate could not run: the Pages route's own bundle,
 *  asked for no list rows. Null on a genuine miss or a failure — the Pages
 *  route 404s on both. */
export const loadPodcastCore = cache(async (slug: string): Promise<Podcast | null> => {
  try {
    const row = await timedQuery("core:bundle", coreViaService(slug), { slug });
    return row?.name ? toPodcast(row) : null;
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[podcast] core fallback failed", { slug, error });
    return null;
  }
});

const NO_ROWS = { nominations: 0, topics: 0, media: 0, episodes: 0, hero_topics: 0 };

async function coreViaService(slug: string): Promise<Record<string, unknown> | null> {
  const { data } = await callService(getPodcastPageBundle, { slug, limits: NO_ROWS });
  return data?.podcast ?? null;
}

/** The podcast the page renders, or null for a 404. Awaited by
 *  `generateMetadata` and the page model alike — one read per request. */
export const loadPodcast = cache(async (slug: string): Promise<Podcast | null> => {
  const gate = await loadPodcastGate(slug);
  if (gate.kind === "ok") return gate.podcast;
  if (gate.kind === "missing") return null;
  return loadPodcastCore(slug);
});

/** `share_overrides.seoDefaultVariant`, read the same way the Pages route does. */
export function seoVariantOf(podcast: Podcast): string | null {
  return overridesFromPageConfig(podcast.page_config)?.seoDefaultVariant ?? null;
}
