import { cache } from "react";
import type { PageViewerIdentity } from "@/app/_shared/lib/viewer/holes";
import type { Episode } from "@/interfaces/episode";
import { SITE_URL } from "@/lib/seo";
import { resolveEpisodeSections, type EpisodeSectionEntry } from "@/lib/episodes/sections";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { episodeLabels, episodePath } from "@/app/_shared/sections/episode/model";
import { createEpisodeData, type EpisodeData } from "./pageData";
import { startPageReads } from "./firstWave";
import { loadEpisodeGate, type CatalogState, type GatePodcast } from "./loaders";

/**
 * EVERY PAGE-LEVEL DECISION, MADE ONCE, FROM THE URL AND CACHED READS ONLY.
 *
 * The model is request-free (docs/playbooks/page.md §2): built from the route's two slugs and the
 * cached gate, never from identity, cookies, headers or the query string. That is what lets a
 * region that renders from it land in the saved page. Holes that need the viewer or the live
 * counts read them themselves (`liveModel.ts`); `?t=`, `?play=1` and `?description=1` are applied
 * in the browser (the player island, `PageEffects`).
 */
export interface EpisodePageModel {
  /** Set only inside the page's viewer holes (`viewerHoles.tsx`): who the viewer slots render for. */
  viewer?: PageViewerIdentity;
  podcast: GatePodcast;
  episode: Episode;
  /** The cached reads (`pageData.ts`) — `await model.data.breakdown()`. */
  data: EpisodeData;
  /** The section column, in order (the hero is pinned above it). */
  sections: EpisodeSectionEntry[];
  /** Nav pills. A section that resolves empty leaves an empty anchor and `PageEffects` hides its pill. */
  navPills: { id: string; label: string }[];
  hasTranscript: boolean;
  dateLabel: string;
  durationLabel: string;
  /** The canonical path and URL. Shares and the canonical tag use these. */
  canonicalPath: string;
  canonicalUrl: string;
  /** This route's own path, as routed: the flows return here. */
  pagePath: string;
  /** The route's slugs (decoded), the key of every read of the page (`firstWave.ts`). */
  route: { slug: string; episodeSlug: string };
  /** The nominate flow on this show, for a follow-up nominee (by slug) or anyone. */
  /** A link into the nominate flow: the quick entry on a guest (on the step the flow opens, given the pair's pledge offer), else the picker on the show. */
  nominateHref: (guestSlug?: string, pledgeOffer?: boolean) => string;
  /** The show's catalog sync state, for the stale-catalog refresh (a per-request side effect). */
  catalog: CatalogState | null;
}

export function buildEpisodePageModel({
  podcast,
  episode,
  catalog,
  routeSlug,
  routeEpisodeSlug,
}: {
  podcast: GatePodcast;
  episode: Episode;
  catalog: CatalogState | null;
  routeSlug: string;
  routeEpisodeSlug: string;
}): EpisodePageModel {
  const hasTranscript = episode.transcript_status === "ready";
  const resolved = resolveEpisodeSections({ hasTranscript });
  const canonicalPath = episodePath(podcast.slug, episode.slug);
  const pagePath = `/podcasts/${routeSlug}/episodes/${routeEpisodeSlug}`;

  return {
    podcast,
    episode,
    // Keyed by the route's slugs, as the first wave started them (`firstWave.ts`).
    data: createEpisodeData({ slug: routeSlug, episodeSlug: routeEpisodeSlug }),
    sections: resolved.filter((s) => !s.pinned),
    navPills: resolved.flatMap((s) => (s.nav ? [{ id: s.id, label: s.nav }] : [])),
    hasTranscript,
    ...episodeLabels(episode),
    canonicalPath,
    canonicalUrl: `${SITE_URL}${canonicalPath}`,
    pagePath,
    route: { slug: routeSlug, episodeSlug: routeEpisodeSlug },
    nominateHref: (guestSlug, pledgeOffer) =>
      nominateFlowHref({ entry: guestSlug ? "quick" : "nominate", podcast: podcast.slug, guest: guestSlug ?? null, returnTo: pagePath, pledgeOffer }),
    catalog,
  };
}

/** A URL segment as typed: decoded when it is a valid escape. */
export function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** The page for a slug pair: its model, a 404 (`missing`), or a gate that could not run (`unavailable`). */
export type EpisodePageResult = { kind: "ok"; model: EpisodePageModel } | { kind: "missing" } | { kind: "unavailable" };

/**
 * The page for a slug pair, from the cached gate only. Every region calls it with the slugs it awaited
 * inside its own boundary; `cache()` builds it once per request. It starts the request's first wave
 * (`startPageReads`: every read by the slugs, none waiting for the gate). `unavailable` is never a 404:
 * the regions render their empty shape and log (docs/playbooks/page.md §2).
 */
export const loadEpisodePage = cache(async (slug: string, episodeSlug: string): Promise<EpisodePageResult> => {
  startPageReads(slug, episodeSlug);
  const gate = await loadEpisodeGate(slug, episodeSlug);
  if (gate.kind !== "ok") return gate;
  return { kind: "ok", model: buildEpisodePageModel({ ...gate, routeSlug: slug, routeEpisodeSlug: episodeSlug }) };
});

/** The page model, or null (a 404, or a gate that could not run: the region renders nothing). */
export const loadEpisodePageModel = cache(async (slug: string, episodeSlug: string): Promise<EpisodePageModel | null> => {
  const page = await loadEpisodePage(slug, episodeSlug);
  return page.kind === "ok" ? page.model : null;
});
