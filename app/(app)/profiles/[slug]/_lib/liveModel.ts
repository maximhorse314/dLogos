import { LEGACY_VIEW_PARAM, parseProfileViewParam, PROFILE_VIEW_PARAM } from "@/lib/profile/viewOverride";
import type { SearchParams } from "@/app/_shared/lib/urlState";
import { loadOwnerWatchlist } from "./loaders/fan";
import { loadProfileLive, loadProfileViewer } from "./loaders/page";
import { loadViewerTopicEngagement } from "./loaders/viewer";
import { normalizeSlug } from "./loaders";
import { toSpeakerStats } from "./speakerBoard";
import type { ProfilePageModel, ProfileView } from "./pageModel";

/**
 * THE LIVE AND VIEWER READS — what only the request knows. A live read is called inside its own
 * hole (a `<Suspense>` with a skeleton of its final size, docs/playbooks/page.md §5) and calls
 * `connection()` before its first read: a saved-page render would abort it
 * (docs/playbooks/caching.md §1). Each is a part of one statement keyed by the slug (`loaders/page.ts`:
 * the live statement, the viewer statement), started in the request's first wave (`firstWave.ts`,
 * `viewerHoles.tsx`). A viewer read answers for `model.viewer`, which only the page's viewer holes set
 * (`viewerHoles.tsx`); any other render has none. None of it is cached.
 */

/** The view a `?v=` asks for (or the retired Pages route's `?view=`, still in old links), or null. */
export async function requestedView(searchParams: Promise<SearchParams>): Promise<ProfileView | null> {
  const params = await searchParams;
  return parseProfileViewParam(params[PROFILE_VIEW_PARAM]) ?? parseProfileViewParam(params[LEGACY_VIEW_PARAM]);
}

/** The live and viewer reads for a page model. */
export function liveData(model: ProfilePageModel) {
  const p = model.profile;
  const slug = normalizeSlug(model.routeSlug);
  const profileId = model.viewer?.profileId ?? null;
  const viewer = () => loadProfileViewer(slug, profileId, model.viewer?.email ?? null);
  return {
    /** The viewer IS this profile (a claimed profile shares the user's profile id). */
    isOwner: async () => !!profileId && profileId === p.id,
    /** The speaker hero's stats line and the welcome's numbers. */
    stats: async () => toSpeakerStats((await loadProfileLive(slug)).stats),
    /** The fan hero's vote totals. */
    voteCounts: async () => (await loadProfileLive(slug)).voteCounts,
    /** The stars. */
    favorited: async () => (await viewer()).favorited,
    /** The podcasts on the board the viewer already voted on. */
    voted: async () => (await viewer()).voted,
    /** Of those, the ones they have shaped topics on (`podcastIds` comma-joined). */
    engaged: async (podcastIds: string) => loadViewerTopicEngagement(profileId, p.x_handle, podcastIds, model.routeSlug),
    /** The owner's own watchlist (private); empty for anyone else. */
    watchlist: async () => (profileId === p.id ? loadOwnerWatchlist(p.id, model.routeSlug) : []),
  };
}
