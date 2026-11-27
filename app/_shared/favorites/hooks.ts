import { useOptimistic, useState, useTransition } from "react";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { KOL_FAVORITES_UPDATED_EVENT, PODCAST_FAVORITES_UPDATED_EVENT } from "@/constants/favoritesEvents";
import type { FavoritePodcast, SpeakerFavorite as KOLFavorite } from "@/services/favorites/types";
import type { Envelope } from "@/types/api";
import { forgetJson, useRead } from "../islands/useJson";
import { loadFavoritePodcasts, loadFavoriteSpeakers, loadSpeakerFavorite, setPodcastFavorite, setSpeakerFavorite } from "./actions";

/**
 * Podcast and speaker favourites for App Router islands: the App copies of
 * `hooks/usePodcastFavorite`, `hooks/useKOLFavorite`, `hooks/usePodcastFavorites`
 * and `hooks/useKOLFavorites`. Same toasts and window events; the reads and writes are the
 * Server Actions in `./actions` (captured on the server), read through `useRead`, and a star
 * flips at once (`useOptimistic`). The Pages hooks also patched every SWR cache holding a
 * favourites list; here the window event does that job: every list read below (and the
 * sidebar's `FavoritesPanel`) re-reads on it.
 */

const PODCASTS_KEY = "favorites:podcasts:";
const SPEAKERS_KEY = "favorites:speakers:";

// Registered once, at import, so it runs before any hook's own listener:
// every hook then re-reads the same fresh request instead of one each.
if (typeof window !== "undefined") {
  window.addEventListener(PODCAST_FAVORITES_UPDATED_EVENT, () => forgetJson((key) => key.startsWith(PODCASTS_KEY)));
  window.addEventListener(KOL_FAVORITES_UPDATED_EVENT, () => forgetJson((key) => key.startsWith(SPEAKERS_KEY)));
}

/** An action's data, or a thrown error (a failed read is not kept, so the next ask retries). */
async function dataOf<T>(read: Promise<Envelope<T>>): Promise<T> {
  const result = await read;
  if (!result.success) throw new Error(result.message || result.error || "Read failed");
  return result.data as T;
}

const NO_PODCASTS: FavoritePodcast[] = [];
const NO_SPEAKERS: KOLFavorite[] = [];
/** The podcast favourites route's default page, which the stars' membership reads. */
const STAR_PAGE = 20;

/** The viewer's favourite podcasts, first page (`usePodcastFavorites()`'s defaults). */
export function useFavoritePodcasts(limit = 10): FavoritePodcast[] {
  const { userInfo } = useAuthState();
  const { data } = useRead(
    userInfo?.id ? `${PODCASTS_KEY}${userInfo.id}:${limit}` : null,
    () => dataOf(loadFavoritePodcasts(limit)),
    { ttlMs: 5000, refreshOn: PODCAST_FAVORITES_UPDATED_EVENT },
  );
  return data?.podcasts || NO_PODCASTS;
}

/** The viewer's favourite speakers, first page (`useKOLFavorites()`'s defaults). */
export function useFavoriteSpeakers(limit = 10): KOLFavorite[] {
  const { userInfo } = useAuthState();
  const { data } = useRead(
    userInfo?.id ? `${SPEAKERS_KEY}${userInfo.id}:${limit}` : null,
    () => dataOf(loadFavoriteSpeakers(limit)),
    { ttlMs: 5000, refreshOn: KOL_FAVORITES_UPDATED_EVENT },
  );
  return data?.favorites || NO_SPEAKERS;
}

/**
 * Whether the viewer follows any podcast or speaker: true or false once both lists answer, null until
 * then, for a signed-out viewer, and when either read failed (so nothing is claimed about a list it
 * could not read). One row of each list; re-read when either list changes.
 */
export function useFollowsAnyone(): boolean | null {
  const { userInfo } = useAuthState();
  const id = userInfo?.id;
  const shows = useRead(id ? `${PODCASTS_KEY}${id}:1` : null, () => dataOf(loadFavoritePodcasts(1)), {
    ttlMs: 5000,
    refreshOn: PODCAST_FAVORITES_UPDATED_EVENT,
  });
  const people = useRead(id ? `${SPEAKERS_KEY}${id}:1` : null, () => dataOf(loadFavoriteSpeakers(1)), {
    ttlMs: 5000,
    refreshOn: KOL_FAVORITES_UPDATED_EVENT,
  });
  if (!id || !shows.data || !people.data) return null;
  return shows.data.podcasts.length > 0 || people.data.favorites.length > 0;
}

/** A value set by a write, shown until the read it was set against is replaced. */
interface Override<V> {
  value: V;
  base: unknown;
}

const authToast = (description: string) => toast({ title: "Authentication required", description, variant: "destructive" });

/**
 * One podcast's favourite state and toggle (`usePodcastFavorite`). The state
 * comes from the viewer's favourites list, one read however many rows ask.
 */
export function usePodcastFavorite(podcastId: string, { disableToasts = false }: { disableToasts?: boolean } = {}) {
  const { userSignedIn, userInfo } = useAuthState();
  const { data } = useRead(
    userSignedIn && userInfo?.id && podcastId ? `${PODCASTS_KEY}${userInfo.id}:${STAR_PAGE}` : null,
    () => dataOf(loadFavoritePodcasts(STAR_PAGE)),
    { ttlMs: 2000, refreshOn: PODCAST_FAVORITES_UPDATED_EVENT },
  );
  const [override, setOverride] = useState<Override<boolean> | null>(null);
  const fromData = !!data?.podcasts?.some((p) => p.id === podcastId);
  const [isFavorited, setOptimistic] = useOptimistic(override && override.base === data ? override.value : fromData);
  const [isPending, startTransition] = useTransition();

  const toggleFavorite = (podcastName?: string): Promise<void> => {
    if (!userSignedIn || !userInfo?.id) {
      if (!disableToasts) authToast("Please log in to favorite podcasts.");
      return Promise.resolve();
    }
    if (isPending) return Promise.resolve();
    const wasFavorited = isFavorited;
    return new Promise((resolve) =>
      startTransition(async () => {
        setOptimistic(!wasFavorited);
        const result = await setPodcastFavorite({ podcastId, favorite: !wasFavorited, podcastName, source: "use_podcast_favorite" }).catch(() => null);
        if (result?.success) {
          setOverride({ value: !wasFavorited, base: data });
          if (!disableToasts) {
            toast({
              title: wasFavorited ? "Removed from favorites" : "Added to favorites!",
              description: result.message || (wasFavorited ? "Podcast removed from your favorites." : "Podcast added to your favorites."),
            });
          }
          window.dispatchEvent(new Event(PODCAST_FAVORITES_UPDATED_EVENT));
        } else if (!disableToasts) {
          if (result?.error === "sign_in") authToast(result.message || "Please log in to favorite podcasts.");
          else toast({ title: "Error", description: "Failed to update favorite status. Please try again.", variant: "destructive" });
        }
        resolve();
      }),
    );
  };

  return { isFavorited, isPending, toggleFavorite };
}

/**
 * One speaker's favourite state and toggle (`useKOLFavorite`).
 * @param identifier the speaker's slug (preferred; X-less speakers have no
 *   handle) or handle — the favourites service resolves either.
 */
export function useSpeakerFavorite(identifier: string, { disableToasts = false }: { disableToasts?: boolean } = {}) {
  const { userSignedIn, userInfo } = useAuthState();
  const { data, isLoading: reading } = useRead(
    userSignedIn && userInfo?.id && identifier ? `${SPEAKERS_KEY}${userInfo.id}:one:${identifier}` : null,
    () => dataOf(loadSpeakerFavorite(identifier)),
    { ttlMs: 5000, refreshOn: KOL_FAVORITES_UPDATED_EVENT },
  );
  const [override, setOverride] = useState<Override<KOLFavorite | null> | null>(null);
  const [favorite, setOptimistic] = useOptimistic(override && override.base === data ? override.value : (data ?? null));
  const [isPending, startTransition] = useTransition();
  const isFavorited = !!favorite;

  /** The write, shown as `optimistic` until it lands; a success holds its answer until the re-read. */
  const write = (optimistic: KOLFavorite | null, add: boolean, comment?: string) =>
    new Promise<Envelope<KOLFavorite | null> | null>((resolve) =>
      startTransition(async () => {
        setOptimistic(optimistic);
        const source = add ? "use_kol_favorite:add" : "use_kol_favorite:remove";
        const result = await setSpeakerFavorite({ identifier, favorite: add, comment: comment || undefined, source }).catch(() => null);
        if (result?.success) setOverride({ value: add ? (result.data ?? optimistic) : null, base: data });
        resolve(result);
      }),
    );

  const failed = (result: Envelope<unknown> | null, fallback: string) => {
    if (disableToasts) return;
    if (result?.error === "sign_in") authToast(result.message || fallback);
    else toast({ title: "Error", description: result?.message || fallback, variant: "destructive" });
  };

  const addFavorite = async (comment?: string): Promise<boolean> => {
    if (!userSignedIn) {
      if (!disableToasts) authToast("Please log in to favorite KOLs");
      return false;
    }
    // No identifier: nothing to favourite (and not an auth problem).
    if (!identifier) return false;
    if (isFavorited) {
      if (!disableToasts) toast({ title: "Already favorited", description: "You have already favorited this KOL" });
      return false;
    }
    const optimistic = { x_handle: identifier.startsWith("@") ? identifier : null, comment: comment || undefined } as KOLFavorite;
    const result = await write(optimistic, true, comment);
    if (!result?.success) {
      failed(result, "Failed to favorite KOL");
      return false;
    }
    window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));
    if (!disableToasts) toast({ title: "Speaker favorited!", description: "Added to your favorite speakers" });
    return true;
  };

  const removeFavorite = async (): Promise<boolean> => {
    if (!userSignedIn) {
      if (!disableToasts) authToast("Please log in to manage favorites");
      return false;
    }
    if (!identifier) return false;
    if (!isFavorited) {
      if (!disableToasts) toast({ title: "Not favorited", description: "This KOL is not in your favorites" });
      return false;
    }
    const result = await write(null, false);
    if (!result?.success) {
      failed(result, "Failed to unfavorite KOL");
      return false;
    }
    window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));
    if (!disableToasts) toast({ title: "Speaker unfavorited!", description: "Removed from your favorite speakers" });
    return true;
  };

  const toggleFavorite = (comment?: string) => (isFavorited ? removeFavorite() : addFavorite(comment));

  return { isFavorited, favorite, isLoading: reading || isPending, addFavorite, removeFavorite, toggleFavorite };
}
