/**
 * A page's og:image, one chain for every page: the registry's steps
 * (`ogImageSteps`: `?t=`, the admin's SEO default, the hero slot, the page
 * default), each checked with a HEAD on its one storage URL, then the page's own
 * photo, then the site image. No side effects: it also returns the images it
 * found due (missing, or a live card past its refresh: served as it is meanwhile,
 * since a redraw lands on the same address), for the caller to hand to the draw
 * route (`requestDraws`). Serializable in and out, so a page may cache it
 * (`app/_shared/share/ogImage.ts`).
 */
import type { Db } from "@/db/client";
import { logEvent } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";
import { statShareImage } from "@/lib/share-templates/probe";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import {
  SHARE_IMAGE_SIZE,
  SITE_SHARE_IMAGE,
  ogImageSteps,
  shareImageEntry,
  type OgImageInput,
  type ShareImageRef,
  type ShareImageRequest,
} from "@/lib/share-templates/registry";
import { isDue, locate, personName, resolveFan, resolvePage } from "./resolve";
import type { ResolvedPage } from "./types";

export interface ResolvedOgImage {
  url: string;
  alt: string | null;
  width: number;
  height: number;
  /** The registry image it is, when it is one. */
  request: ShareImageRequest | null;
}

export interface OgResolveInput extends OgImageInput {
  /** The page's custom slots' stored URLs, by slot (nomination only). */
  customUrls?: Record<number, string>;
  /** Used, in order, when no generated image exists yet. */
  fallbacks?: ReadonlyArray<string | null | undefined>;
}

function altFor(page: ResolvedPage, request: ShareImageRequest): string {
  return shareImageEntry(request.image).alt({
    guest: page.person ? personName(page.person) : undefined,
    podcast: page.podcast?.name,
    episode: page.episode?.title,
    poll: page.poll?.question,
  });
}

/** The chain's last resort: the page's own photo, then the site image. */
export const ogFallback = (input: OgResolveInput): ResolvedOgImage => ({
  url: input.fallbacks?.map((u) => (u ? unwrapProxiedImage(u) : "")).find(Boolean) ?? SITE_SHARE_IMAGE,
  alt: null,
  request: null,
  ...SHARE_IMAGE_SIZE,
});

export interface OgResolution {
  image: ResolvedOgImage;
  /** Images the chain wanted that are due a draw (never a fan's: only its owner may have it drawn). */
  missing: ShareImageRequest[];
  /** A read failed or a storage check could not tell, so `image` may stand in for a better one: a cache holds it briefly. */
  failed: boolean;
}

export interface OgResolveCall extends OgResolveInput {
  ref: ShareImageRef;
  /** The page, already resolved by the caller (`resolvePage`); read here when absent. */
  page?: ResolvedPage | null;
}

/**
 * Never throws: any failure answers with the fallbacks, and says so (`failed`), so a page's
 * metadata always has an image.
 */
export async function resolveOgImage(db: Db, { ref, page: held, ...input }: OgResolveCall): Promise<OgResolution> {
  const steps = ogImageSteps(ref.page, input);
  const missing: ShareImageRequest[] = [];
  let failed = false;
  const done = (image: ResolvedOgImage): OgResolution => ({ image, missing, failed });
  // Demo mode has no storage: the fallbacks, quietly.
  if (!steps.length || isDemoMode()) return done(ogFallback(input));
  try {
    const page = held === undefined ? await resolvePage(db, ref) : held;
    if (!page) return done(ogFallback(input));
    const now = Date.now();
    for (const step of steps) {
      if ("customSlot" in step) {
        const url = unwrapProxiedImage(input.customUrls?.[step.customSlot] ?? "");
        if (url) return done({ url, alt: null, request: null, ...SHARE_IMAGE_SIZE });
        continue;
      }
      const request = { ref: page.ref, ...step.image };
      const fan = request.fan ? await resolveFan(db, page, request.fan) : null;
      const where = locate(page, request, fan);
      if (!where) continue;
      const stat = await statShareImage(where.url);
      if (stat.state === "unknown") failed = true;
      // A fan's card is drawn only for its owner (it may state their money): served if it exists, never drawn from here.
      if (shareImageEntry(where.request.image).scope !== "fan" && isDue(where.request, stat, now)) missing.push(where.request);
      if (stat.state === "exists") return done({ url: where.url, alt: altFor(page, where.request), request: where.request, ...SHARE_IMAGE_SIZE });
    }
    return done(ogFallback(input));
  } catch (error) {
    logEvent("warn", "share cards: og:image resolution failed", { error: (error as Error)?.message ?? String(error) });
    failed = true;
    return done(ogFallback(input));
  }
}
