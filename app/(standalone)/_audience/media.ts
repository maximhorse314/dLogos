import { renderableImage } from "@/lib/images/renderable";
import { artworkLoads, photoLoads } from "@/app/_shared/lib/imageLoads";
import type { ShowcaseFan } from "@/services/discovery";
import { recentPublicVoters } from "@/app/_shared/lib/showcase";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/**
 * Server helpers for the persona pages' real people and real shows (/about-us, /for-hosts,
 * /for-guests, /sponsors, /for-beneficiaries): render-ready photo and artwork URLs, HEAD checks,
 * and the recent public voters the pages draw from. Uncached: each page reads them inside its
 * own deploy-tier `"use cache"` body.
 *
 * Photos and artwork are HEAD-checked before they are used (`app/_shared/lib/imageLoads.ts`):
 * a mark that no longer loads would fall back to initials on the very surfaces that exist to show
 * real people.
 */

/**
 * A deploy-tier read whose answer is empty or unusable (no nominations, no live photos): thrown in
 * the read, turned into `null` by `usable`, and cached for seconds instead of the deploy's lifetime,
 * so the build leaves the region as a per-request hole instead of baking an empty one in. An error
 * thrown inside `"use cache"` fails the prerender; a value does not.
 */
export class Unusable extends Error {}

/**
 * The body of a persona page's `"use cache"` read: an `Unusable` answer comes back as null, and
 * any other failure too, logged and held for seconds (`nullOnFailure`).
 */
export async function usable<T>(label: string, read: () => Promise<T>): Promise<T | null> {
  return nullOnFailure(
    label,
    async () => {
      try {
        return await read();
      } catch (error) {
        if (error instanceof Unusable) return null;
        throw error;
      }
    },
    { page: "audience" },
  );
}

/** Ten years is "all time" for a windowed ranking. */
export const ALL_TIME_DAYS = 3650;

/** Render-ready URL for a profile photo (storage filename resolved, X's larger size), or null. */
export function faceUrl(raw: string | null | undefined): string | null {
  return renderableImage(raw, "person");
}

/** Render-ready artwork, or null for a missing image or a stock placeholder. */
export function showArtwork(raw: string | null | undefined): string | null {
  return renderableImage(raw, "show");
}

export { artworkLoads, photoLoads };

export interface Fan {
  name: string;
  image: string;
}

/**
 * Recent public voters with a photo that still loads, newest first, named by `label` (their full
 * name by default). Throws when there are none, so a failed build read is never baked in as "no
 * fans" (`createDeployRead` reads again per request).
 */
export async function readRecentFans(count: number, label: (fan: ShowcaseFan) => string = (fan) => fan.name): Promise<Fan[]> {
  const candidates = (await recentPublicVoters(count * 6)).filter((f) => f.imageUrl).slice(0, count * 3);
  const live = await Promise.all(candidates.map((f) => photoLoads(f.imageUrl)));
  const fans = candidates
    .filter((_, i) => live[i])
    .slice(0, count)
    .flatMap((f) => {
      const image = faceUrl(f.imageUrl);
      const name = label(f);
      return image && name ? [{ name, image }] : [];
    });
  if (fans.length === 0) throw new Unusable("fans: no live photos");
  return fans;
}
