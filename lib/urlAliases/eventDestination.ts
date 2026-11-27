import { PODCAST_EVENTS, type PodcastEvent } from "@/constants/podcastEvents";

/**
 * An event short link's (`/d/beyond-tomorrow`, …) destination, the pure half shared by `proxy.ts`
 * (which answers the 307 or a real 404) and the event pages under `app/(standalone)/d/` (the
 * fallback when the proxy's read fails). The show was imported separately into production and
 * staging, so its slug differs: the form is under the first of the event's slugs this environment
 * has (production first, so production pays one read).
 */

/** Whether this environment has the show at `slug`. Throws when the read fails. */
export type ShowLookup = (slug: string) => Promise<boolean>;

/** The event whose short link is `pathname`, or null. */
export function podcastEventByShortPath(pathname: string): PodcastEvent | null {
  return PODCAST_EVENTS.find((event) => event.shortPath === pathname) ?? null;
}

/** The event's form path in this environment, or `null` when none of its shows is here. */
export async function eventDestination(event: PodcastEvent, hasShow: ShowLookup): Promise<string | null> {
  for (const slug of event.podcastSlugs) {
    if (await hasShow(slug)) return `/podcasts/${slug}/${event.path}`;
  }
  return null;
}
