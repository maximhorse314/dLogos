import { cache } from "react";
import { cacheLife } from "next/cache";
import { discoveryBundle } from "./discovery";
import { nullOnFailure } from "./nullOnFailure";
import { PICK_QUERIES, pickEpisode, pickNomination, pickPodcast, pickProfile } from "./savedPages";

/**
 * THE APP SHELL'S SITE-WIDE READS, ONE STATEMENT (docs/playbooks/services.md §4 rule 7; entries: caching.md §4).
 * The root and app layouts read, on every page: the footer's strip (the admin pins) and constellation
 * (the month's top speakers and shows), and the root shell prefetch's saved-page picks (the same
 * rankings `generateStaticParams` picks from). All are deploy tier and viewer-free, so they are one
 * `getDiscoveryBundle` statement in one `"use cache"` entry; each region awaits only its own part
 * (`siteFooter/loaders.ts`, `SavedShellPrefetch.tsx`) through its own cached body, so a region's
 * post-processing (the strip's picture checks) never holds another. Before: 7 statements
 * (`layoutWaves.pglite.ts`).
 */

/** The constellation's pool: two rail pages of each, as the nominate rails it replaced. */
export const SKY_PER_KIND = 24;

const SHELL_QUERY = {
  nominations: { savedPick: PICK_QUERIES.nomination },
  podcasts: { savedPick: PICK_QUERIES.podcast, sky: { sort: "window", windowDays: 30, limit: SKY_PER_KIND } },
  speakers: { savedPick: PICK_QUERIES.profile, sky: { sort: "month", limit: SKY_PER_KIND } },
  featured: true,
  topShowEpisode: PICK_QUERIES.episode,
} as const;

async function shellReadsCached() {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("shell reads", () => discoveryBundle(SHELL_QUERY), { page: "shell" });
}

/** The shell's bundle, once per request (`null` when the read failed: held for seconds, `nullOnFailure`). */
export const loadShellReads = cache(shellReadsCached);

/** The bundle, or a throw for the caller's own `nullOnFailure` (so a failed read is never held for the deploy). */
export async function shellReads() {
  const reads = await loadShellReads();
  if (!reads) throw new Error("the shell's site-wide reads failed");
  return reads;
}

/** The saved-page params the build picked, from the bundle, for the four routes the root prefetch names (`ROOT_SHELL_PREFETCH`); `null` when there is no page. */
export const SHELL_PICKS = {
  nomination: async () => pickNomination((await shellReads()).nominations.savedPick),
  podcast: async () => pickPodcast((await shellReads()).podcasts.savedPick),
  profile: async () => pickProfile((await shellReads()).speakers.savedPick),
  episode: async () => pickEpisode((await shellReads()).topShowEpisode),
} as const;
