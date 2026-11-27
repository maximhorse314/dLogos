import type { Db } from "@/db/client";
import { isDemoMode } from "@/mocks/demo/flags";
import { statShareImage } from "@/lib/share-templates/probe";
import {
  cleanShareSubject,
  composerImagePath,
  publicShareImageUrl,
  shareImageEntry,
  shareImagesOf,
  storedShareImageRequests,
  type ShareImageKey,
  type ShareImageRef,
  type ShareImageRequest,
  type ShareTheme,
} from "@/lib/share-templates/registry";
import { isDue, locate, profileSlugById, resolveFan, resolvePage, shareImageRefByIds } from "./resolve";
import type { DrawJob, FanRow, ResolvedPage, ResolvedShareImage } from "./types";

/**
 * Asking for share images, with no drawing: what a page, an action or a vote needs to know (each
 * image's one address) and which images are due a draw. Handing the due ones to the draw route is
 * the caller's side effect, off the response path (`app/_shared/share/draws.ts`).
 */

const refKey = (ref: ShareImageRef) => `${ref.page}:${JSON.stringify(ref.ids)}`;

export interface ShareImagesInput {
  requests: ShareImageRequest[];
  /**
   * The signed-in viewer's profile id: a fan entry (`ownerOnly`) resolves only when it is keyed by
   * this profile's slug, because it may state their pledge or boost.
   */
  viewerProfileId?: string | null;
}

/**
 * Each request's image (URL, `?t=`, canonical request), null where the page or the fan does not
 * exist or the entry is not addressable. Demo mode resolves nothing (it has no storage).
 */
export async function requestShareImages(db: Db, { requests, viewerProfileId }: ShareImagesInput): Promise<Array<ResolvedShareImage | null>> {
  if (isDemoMode() || !requests.length) return requests.map(() => null);
  const pages = new Map<string, Promise<ResolvedPage | null>>();
  const fans = new Map<string, Promise<FanRow | null>>();
  let viewerSlug: Promise<string | null> | null = null;
  const pageOf = (ref: ShareImageRef) => {
    const k = refKey(ref);
    if (!pages.has(k)) pages.set(k, resolvePage(db, ref));
    return pages.get(k)!;
  };
  return Promise.all(
    requests.map(async (request) => {
      const page = await pageOf(request.ref);
      if (!page) return null;
      let fan: FanRow | null = null;
      if (request.fan) {
        const slug = cleanShareSubject(request.fan);
        if (!slug) return null;
        // Only the fan a card is keyed by may have it (it may state their money): their own profile slug.
        if (shareImageEntry(request.image).ownerOnly) {
          viewerSlug ??= viewerProfileId ? profileSlugById(db, viewerProfileId) : Promise.resolve(null);
          if (slug !== cleanShareSubject(await viewerSlug)) return null;
        }
        const k = `${refKey(page.ref)}:${slug}`;
        if (!fans.has(k)) fans.set(k, resolveFan(db, page, slug));
        fan = await fans.get(k)!;
      }
      return locate(page, request, fan);
    }),
  );
}

/**
 * The draws due for these images: each one missing, or a live card past its refresh (one HEAD on
 * its URL); every one when forced (the hub's Regenerate, an override save). Never throws: an image
 * whose check fails is not drawn.
 */
export async function dueDraws(images: Array<ResolvedShareImage | null>, { force = false }: { force?: boolean } = {}): Promise<DrawJob[]> {
  const found = images.filter((i): i is ResolvedShareImage => i !== null);
  if (force) return found.map((i) => ({ request: i.request, force: true }));
  const now = Date.now();
  const stats = await Promise.all(found.map((i) => statShareImage(i.url)));
  return found.filter((i, n) => isDue(i.request, stats[n], now)).map((i) => ({ request: i.request, force: false }));
}

/**
 * A hub composer card: one entry of the page drawn at its deterministic composer address. Returns
 * the URL and the job; the caller fires the job (it overwrites any earlier draw, so the hub waits
 * for a file written since it asked). Null in demo mode or for an entry with no address.
 */
export function composerCard(ref: ShareImageRef, image: ShareImageKey, theme: ShareTheme): { url: string; job: DrawJob } | null {
  if (isDemoMode()) return null;
  const path = composerImagePath({ ref, image, theme });
  const url = path ? publicShareImageUrl(path) : null;
  return url ? { url, job: { request: { ref, image, theme }, compose: true, force: true } } : null;
}

type PageIds = Parameters<typeof shareImageRefByIds>[1];

/**
 * What a new vote asks for: the nomination's, its show's and its speaker's `vote` images, named by
 * slugs (the pair's ids are read as slugs first). Empty in demo mode or for a pair with no page.
 */
export async function voteShareImageRequests(db: Db, pair: { podcastId: string; nomineeProfileId: string }): Promise<ShareImageRequest[]> {
  if (isDemoMode()) return [];
  const ref = await shareImageRefByIds(db, { kind: "nomination", podcastId: pair.podcastId, profileId: pair.nomineeProfileId });
  if (ref?.page !== "nomination") return [];
  const pages: ShareImageRef[] = [ref, { page: "podcast", ids: { podcast: ref.ids.podcast } }, { page: "speaker", ids: { person: ref.ids.person } }];
  return pages.flatMap((page) => shareImagesOf(page.page, { trigger: "vote" }).map((image) => ({ ref: page, image })));
}

/**
 * Every stored image of a page named by ids: what a content change the images state (the admin's
 * share overrides, a link change) redraws, since a redraw overwrites each image at its address.
 */
export async function storedShareImageRequestsByIds(db: Db, ids: PageIds): Promise<ShareImageRequest[]> {
  const ref = await shareImageRefByIds(db, ids);
  return ref ? storedShareImageRequests(ref) : [];
}
