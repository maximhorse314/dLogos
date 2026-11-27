import { profileUrl } from "@/lib/seo/profileUrl";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import type { SkyItem, SkyPool } from "./footerLogic";

/** `img()`'s stand-in for a missing picture: the sky is only real faces and artwork. */
const STAND_IN = "/images/podcast_banner.png";

type Optimize = (src: string) => { src: string; srcSet?: string };

/**
 * The trending speakers and shows (the nominate rails' rows) as constellation
 * marks. A row with no picture is dropped rather than drawn as initials, and so
 * is one with no page to link to, since every mark is a link. `optimize` turns
 * the render-ready URL into the optimizer's sized `src`/`srcSet`.
 */
export function toSkyPool(
  speakers: Pick<LiveSpeaker, "key" | "slug" | "name" | "imageUrl">[],
  shows: Pick<LiveShow, "key" | "slug" | "name" | "imageUrl">[],
  optimize: Optimize,
): SkyPool {
  const seen = new Set<string>();
  const mark = (key: string, name: string, href: string, url: string): SkyItem[] => {
    if (!url || url === STAND_IN || seen.has(key)) return [];
    seen.add(key);
    return [{ key, name, href, ...optimize(url) }];
  };
  return {
    faces: speakers.flatMap((sp) => (sp.slug ? mark(`p:${sp.key}`, sp.name, profileUrl(sp.slug), sp.imageUrl) : [])),
    shows: shows.flatMap((sh) => (sh.slug ? mark(`s:${sh.key}`, sh.name, `/podcasts/${sh.slug}`, sh.imageUrl) : [])),
  };
}
