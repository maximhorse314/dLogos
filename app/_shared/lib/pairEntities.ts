import { cache } from "react";
import { cacheLife } from "next/cache";
import { getPodcastCounts, getPodcastGate } from "@/services/podcasts";
import { callService } from "@/lib/services/callService";
import { getProfileGate } from "@/services/profiles";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { MISS_LIFE, nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { timedQuery } from "@/app/_shared/lib/timing";
import { listCatalysts } from "@/services/catalysts";
import { isWebSpeaker } from "@/lib/nominate/logic";
import { podcastToShow, profileToSpeaker, taggableCatalysts, type LiveShow, type LiveSpeaker, type PodcastRow, type ProfileRow, type TagCatalyst } from "@/lib/nominate/liveData";

/**
 * The nominate flow's cards for a speaker or a show BY SLUG (`loadSpeaker`, `loadShow`: what the
 * rails and steps render), and a pair's taggable catalysts (the flow and the play sections' share
 * sheet), through the Drizzle services. A vote resolves its pair with `nominations.resolvePair`,
 * never through these cards. `entity` tier; a miss is held briefly (`MISS_LIFE`); a failed read is
 * `undefined`, held seconds.
 */

const log = <T>(label: string, read: Promise<T>) => timedQuery(label, read, { page: "nominate" });

/** A speaker BY SLUG, and only by slug: the flow's URL identifier. `undefined` = the read failed. */
async function speakerCached(slug: string): Promise<LiveSpeaker | null | undefined> {
  "use cache";
  try {
    const { data: gate } = await callService(getProfileGate, { slug });
    const row = gate ? { id: gate.id, slug: gate.slug, x_handle: gate.x_handle, first_name: gate.first_name, last_name: gate.last_name, username: gate.username, image_url: gate.image_url, categories: gate.categories } as ProfileRow : null;
    const speaker = row ? profileToSpeaker(row) : null;
    const found = speaker && speaker.slug === slug ? speaker : null;
    if (found) cacheLife("entity");
    else cacheLife(MISS_LIFE);
    return found;
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[nominate] speaker read failed", { slug, error: String(error) });
    cacheLife("seconds");
    return undefined;
  }
}

export const loadSpeaker = cache(async (slug: string): Promise<LiveSpeaker | null> => (await log("speaker", speakerCached(slug))) ?? null);

/** A show by slug with its real nomination total (distinct nominees). `undefined` = the read failed. */
async function showCached(slug: string): Promise<LiveShow | null | undefined> {
  "use cache";
  try {
    const { data: gate } = await callService(getPodcastGate, { slug });
    const counts = gate ? (await callService(getPodcastCounts, { podcastId: gate.id })).data : null;
    const amounts = (gate?.page_config as { pledge_amounts?: unknown } | null)?.pledge_amounts;
    const row: (PodcastRow & { pledgeAmounts?: number[] | null }) | null = gate
      ? {
          id: gate.id,
          slug: gate.slug,
          name: gate.name,
          image_url: gate.image_url,
          categories: gate.categories,
          nominations_count: counts?.nominees ?? null,
          pledgeAmounts: Array.isArray(amounts) ? amounts.filter((n): n is number => typeof n === "number") : null,
        }
      : null;
    const show = row ? podcastToShow(row) : null;
    const found = show ? { ...show, ...(row?.pledgeAmounts !== undefined ? { pledgeAmounts: row.pledgeAmounts } : {}) } : null;
    if (found) cacheLife("entity");
    else cacheLife(MISS_LIFE);
    return found;
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[nominate] show read failed", { slug, error: String(error) });
    cacheLife("seconds");
    return undefined;
  }
}

export const loadShow = cache(async (slug: string): Promise<LiveShow | null> => (await log("show", showCached(slug))) ?? null);

/** A pair's taggable catalysts (content tier; a failed read is held seconds and reads as none). */
async function catalystsCached(podcastId: string, nomineeProfileId: string): Promise<TagCatalyst[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("catalysts", () => readCatalysts(podcastId, nomineeProfileId), { page: "nominate" });
}

async function readCatalysts(podcastId: string, nomineeProfileId: string): Promise<TagCatalyst[]> {
  const { data } = await callService(listCatalysts, { podcastId, nomineeProfileId });
  return taggableCatalysts(data.catalysts);
}

/** A pair's taggable catalysts by its ids. */
export async function loadCatalystsOfPair(podcastId: string, nomineeProfileId: string): Promise<TagCatalyst[]> {
  return (await log("catalysts", catalystsCached(podcastId, nomineeProfileId))) ?? [];
}

/** The flow's catalysts for its picked speaker and show (none for a web pick, not on dLogos yet). */
export async function loadCatalysts(speaker: LiveSpeaker, show: LiveShow): Promise<TagCatalyst[]> {
  if (!show.id || isWebSpeaker(speaker) || !speaker.profileId) return [];
  return loadCatalystsOfPair(show.id, speaker.profileId);
}
