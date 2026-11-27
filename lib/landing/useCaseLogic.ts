import type { Nominee, WallShow } from "./data";
import { artThumb } from "./imageUrls";

/*
 * "Who it's for" — the tabs, faces and portrait rules, pure (no React). Split
 * out of `UseCasesSection.tsx` (which re-exports the public ones) so the App
 * Router landing's island imports the one definition.
 */

/** Portrait swap cadence for the Speakers and Podcasters tabs. */
export const PORTRAIT_ROTATE_MS = 1500;
/** How many faces/plates each rotating tab cycles through. */
export const PORTRAIT_POOL = 6;

export type UseCaseTab = "Fans" | "Speakers" | "Podcasters";

/** Order follows the sequence a nomination actually moves through: a fan starts
 *  it, a speaker accepts, a show books it. Fans lead because they are the only
 *  side that can act on this page today, and TABS[0] is the default tab. */
export const TABS: UseCaseTab[] = ["Fans", "Speakers", "Podcasters"];

/** The faces the Speakers tab rotates through. Hand-picked so the panel reads
 *  as "people you would want on a show", which the top-voted nominees did not
 *  (they skew to whoever one campaign pushed hardest that week). Same-origin
 *  files, so no proxy. */
export const SPEAKER_FACES: { src: string; name: string }[] = [
  { src: "/faces/obama.jpg", name: "Barack Obama" },
  { src: "/faces/neil.JPG", name: "Neil deGrasse Tyson" },
  { src: "/faces/zendaya.JPG", name: "Zendaya" },
  { src: "/faces/mark_cuban.jpg", name: "Mark Cuban" },
  { src: "/faces/lebron.jpeg", name: "LeBron James" },
  { src: "/faces/sam_altman.jpg", name: "Sam Altman" },
];

/** Shown under a face with no open nomination in the landing data: a claim
 *  about the product, never about the person on screen. */
export const SPEAKERS_GENERIC_FOOTNOTE = "Fans nominate the speakers they want to hear, on the shows they already follow.";

/** One frame of a rotating portrait stack. */
export interface Portrait {
  src: string;
  alt: string;
  /** Set only when the tab's footnote is a claim about THIS portrait. */
  footnote?: string;
}

/**
 * The rotating portraits for a tab. Speakers cycle SPEAKER_FACES, podcasters
 * real shows off the prod records the rest of the page renders. Fans stay a
 * single frame: that tab is about the audience, not about a person we can name.
 *
 * A speaker's footnote travels WITH its portrait rather than living in CONTENT,
 * because it is a claim about the face on screen. It states a nomination count
 * only when the landing data actually carries an open nomination for that
 * name; otherwise it falls back to a sentence about the product.
 *
 * Pure and exported so the rules above are assertable without a browser: the
 * pane this is verified in cannot fire the tab's click handler.
 */
export function portraitsForTab(
  tab: UseCaseTab,
  nominees: Nominee[],
  wallShows: WallShow[],
  fallbackPortrait: Portrait,
): Portrait[] {
  const fallback = [fallbackPortrait];
  if (tab === "Speakers") {
    const showsByName = new Map<string, Set<string>>();
    for (const nominee of nominees) {
      const key = nominee.name.trim().toLowerCase();
      const shows = showsByName.get(key) ?? new Set<string>();
      shows.add(nominee.showName);
      showsByName.set(key, shows);
    }
    return SPEAKER_FACES.slice(0, PORTRAIT_POOL).map(({ src, name }) => {
      const shows = showsByName.get(name.toLowerCase());
      return {
        src,
        alt: name,
        footnote: shows
          ? `${shows.size} ${shows.size === 1 ? "show has" : "shows have"} open nominations for ${name}.`
          : SPEAKERS_GENERIC_FOOTNOTE,
      };
    });
  }
  if (tab === "Podcasters") {
    const shows = wallShows
      .map((show) => ({ src: show.imageUrl ? artThumb(show.imageUrl, 800) : "", alt: `${show.name} show artwork` }))
      .filter((portrait) => portrait.src)
      .slice(0, PORTRAIT_POOL);
    return shows.length > 0 ? shows : fallback;
  }
  return fallback;
}

