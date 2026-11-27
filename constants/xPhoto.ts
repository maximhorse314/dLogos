/**
 * X profile photos, and why we keep our own copy.
 *
 * The link X hands out for a profile photo (pbs.twimg.com/profile_images/<id>/…)
 * only works while it is that person's current photo. The day they change their
 * picture X deletes the old file, and the link returns 404 for good. Measured on
 * prod 2026-09-30: 1,539 of the 7,002 X links saved in `profiles.image_url` were
 * already dead, and every surface drawing one (the page, the share cards, the
 * og:image) fell back to initials.
 *
 * So every place that saves an X photo stores a copy in our own bucket instead
 * (`storeXPhoto` in services/profilePhotoService.ts, which ops-runner imports
 * too). This file is the one definition both runtimes share:
 * what counts as an X photo link, which renditions to try, and where the copy
 * lives. No imports, by the shared-contract rule.
 */

export const X_PHOTO_BUCKET = "speaker-profile-images";

/** One X photo: the id X gives the upload, its file name, and its extension. */
export interface XPhoto {
  id: string;
  name: string;
  ext: string;
}

// X serves one upload under several size suffixes; they are all the same photo.
const X_PHOTO_RE =
  /^https:\/\/pbs\.twimg\.com\/profile_images\/(\d+)\/([^/?#]+?)(?:_(?:normal|bigger|mini|reasonably_small|\d+x\d+))?\.(jpe?g|png|gif|webp)(?:[?#].*)?$/i;

export function parseXPhotoUrl(url: string | null | undefined): XPhoto | null {
  if (!url) return null;
  const m = X_PHOTO_RE.exec(url.trim());
  if (!m) return null;
  return { id: m[1], name: m[2], ext: m[3].toLowerCase() };
}

/**
 * Where to fetch the photo from, in order. The 400px rendition covers every
 * surface (the largest draw is a ~260px share-card mark), and an original can
 * run to megabytes; the saved link is the fallback for a photo X never made a
 * 400px copy of.
 */
export function xPhotoSourceUrls(url: string | null | undefined): string[] {
  const photo = parseXPhotoUrl(url);
  if (!photo || !url) return [];
  const sized = `https://pbs.twimg.com/profile_images/${photo.id}/${photo.name}_400x400.${photo.ext}`;
  return sized === url ? [url] : [sized, url];
}

/**
 * The copy's path in X_PHOTO_BUCKET. Keyed on X's own photo id, so the same
 * photo always lands on the same object and a re-run overwrites rather than
 * duplicates. X never reuses an id for a different image, which is also why the
 * object can be cached for a year.
 */
export function xPhotoStoragePath(photo: XPhoto, ext: string): string {
  return `x/${photo.id}-${photo.name}.${ext}`;
}
