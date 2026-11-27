import { cache } from "react";
import { cacheLife } from "next/cache";
import { getImageProps } from "next/image";
import { FEATURED_NOMINATIONS } from "@/lib/landing/data";
import { generatePodGuestUrl } from "@/utils/utils";
import { shellReads } from "@/app/_shared/lib/shellReads";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { artworkLoads, photoLoads } from "@/app/_shared/lib/imageLoads";
import { renderableImage } from "@/lib/images/renderable";
import type { FooterNominationItem, SkyPool } from "./footerLogic";
import { toSkyPool } from "./skyPool";

/**
 * THE FOOTER'S READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4). The
 * footer is in the App Shell, and a page re-renders at the shortest lifetime inside it, so a
 * shorter one here would shorten every built page's. Neither read is per viewer.
 *
 * - **The strip**: the admin-pinned nominations (`services/discovery` `listFeaturedNominations`);
 *   the hand-authored `FEATURED_NOMINATIONS` when that read fails or is empty. A pin made after the
 *   deploy shows at the next one.
 * - **The constellation**: the speakers and shows with the most votes in the last 30 days.
 *
 * Both come from the shell's one-statement bundle (`app/_shared/lib/shellReads.ts`, with the root
 * prefetch's picks); each keeps its own cached body, so the strip's picture checks hold only the strip.
 */

const read = createDeployRead("footer");
const LOG = { page: "footer" };

function fallbackFooterNominations(): FooterNominationItem[] {
  return FEATURED_NOMINATIONS.map((n) => ({
    href: n.href,
    handle: n.handle,
    showSlug: n.showSlug,
    votes: n.votes,
    name: n.name,
    showName: n.showName,
    imageUrl: n.imageUrl,
    showImageUrl: n.showImageUrl,
  }));
}

/**
 * The strip's pictures, HEAD-checked once per build: a dead one (a rotted X avatar) is dropped, so
 * its mark draws the initials and no visitor requests a 404. One that dies after the deploy is
 * hidden over its initials by `FooterEffects`.
 */
async function withLivePictures(items: FooterNominationItem[]): Promise<FooterNominationItem[]> {
  const [faces, arts] = await Promise.all([
    Promise.all(items.map((n) => photoLoads(n.imageUrl))),
    Promise.all(items.map((n) => artworkLoads(renderableImage(n.showImageUrl, "show")))),
  ]);
  return items.map((n, i) => ({
    ...n,
    imageUrl: faces[i] ? n.imageUrl : "",
    showImageUrl: arts[i] ? n.showImageUrl : "",
  }));
}

async function featuredCached(): Promise<FooterNominationItem[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("featured", async () => withLivePictures(await featuredItems()), LOG);
}

async function featuredItems(): Promise<FooterNominationItem[]> {
  return (await shellReads()).featured.flatMap((n) => {
    // Slug first: canonical, and the handle URL only reaches the page by a 308.
    const href = generatePodGuestUrl(n.podcast.slug, n.nominee?.slug || `@${n.xHandle}`);
    if (!href) return [];
    return [
      {
        href,
        handle: n.xHandle,
        showSlug: n.podcast.slug,
        votes: n.votes,
        name: n.nominee?.name || n.xHandle,
        showName: n.podcast.name || "Podcast",
        imageUrl: n.nominee?.imageUrl ?? "",
        showImageUrl: n.podcast.imageUrl ?? "",
      },
    ];
  });
}

export const loadFooterNominations = cache(async (): Promise<FooterNominationItem[]> => {
  const live = await read("featured", () => featuredCached(), []);
  return live.length > 0 ? live : fallbackFooterNominations();
});

/** Riders are drawn up to ~90px; 96 (and 192 for 2x) from the optimizer's `imageSizes`. */
const RIDER_PX = 96;

function optimizeRider(src: string) {
  const { props } = getImageProps({ src, alt: "", width: RIDER_PX, height: RIDER_PX });
  return { src: props.src, srcSet: props.srcSet };
}

async function skyCached(): Promise<SkyPool | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("sky", readSky, LOG);
}

async function readSky(): Promise<SkyPool> {
  const { speakers: { sky: speakers }, podcasts: { sky: shows } } = await shellReads();
  return toSkyPool(
    speakers.map((sp) => ({ key: sp.id, slug: sp.slug ?? "", name: sp.name, imageUrl: sp.imageUrl ?? "" })),
    shows.map((sh) => ({ key: sh.id, slug: sh.slug, name: sh.name, imageUrl: sh.imageUrl ?? "" })),
    optimizeRider,
  );
}

export const loadSkyPool = cache(() => read("sky", () => skyCached(), { faces: [], shows: [] } as SkyPool));
