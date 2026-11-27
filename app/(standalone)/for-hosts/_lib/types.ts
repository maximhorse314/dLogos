/**
 * The data /for-hosts renders. Every image is render-ready (`renderableImage`), so no component
 * resolves a raw URL.
 */

/**
 * A real show for the "every tile is a show" wall. The covers are a committed
 * snapshot (`_lib/wallShows.ts`, `scripts/podcasters/snapshot-wall.mjs`),
 * served as static files at two sizes.
 */
export interface WallShow {
  id: string;
  name: string;
  /** The 192px cover. */
  image: string;
  /** The 96px cover, for small tiles. */
  imageSmall: string;
}

/** A real person, for the gold rings on the two canvases. */
export interface GuestFace {
  name: string;
  initials: string;
  /** A photo that answered a HEAD check when the page was built, else null. */
  image: string | null;
}

/** A real fan who voted in public and has a photo that still loads. */
export interface FanFace {
  name: string;
  image: string;
}

/** One row of "Top requests": a real fan and the real nomination they voted for. */
export interface FanRequest {
  key: string;
  guest: string;
  show: string;
  /** Fan votes on the nomination. */
  votes: number;
  href: string;
  /** The latest public voter on this nomination whose photo still loads; `name` is first name + last initial. */
  fan: { name: string; initials: string; image: string };
}

/** Per-show fan activity for a search result, read on demand. */
export interface ShowActivity {
  votes: number;
  nominations: number;
}

/** One "Find your show" result: the show, and its fan activity when it could be read. */
export interface ShowHit {
  id: string;
  name: string;
  slug: string;
  /** Render-ready artwork, or null for initials. */
  image: string | null;
  episodes: number | null;
  activity: ShowActivity | null;
}
