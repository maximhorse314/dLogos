/**
 * Share-image storage paths that are NOT registry images (those are
 * `shareImagePath` in `registry.ts`): the Admin Hub's custom uploads (the nine
 * slots) and the namespace guard the upload
 * route deletes through. All in the seo-images bucket.
 */

const BUCKET_NAME = "seo-images";

function getSupabaseUrl(): string | null {
  return process.env.NEXT_PUBLIC_SUPABASE_URL ?? null;
}

// ─── Admin Hub Custom Share Images (all three page kinds) ────────────────────

/**
 * Storage path for an admin-uploaded custom share image on ANY page kind.
 * e.g. "share/hub/nomination/lex-fridman/elon-musk/c1.jpg".
 *
 * Addressed by SLUG (every profile has one, a handle is optional), never by an X
 * handle like the retired `share/guest/...` paths. `key` is built by
 * resolveStorageKey from the row's own slug(s), never from a caller.
 *
 * NOTE nomination rows backfilled from `nomination_custom_share_templates` keep
 * their LEGACY `image_url`; the row's stored url is authoritative and only new
 * uploads land here.
 */
export function getCustomShareImagePath(kind: string, key: string, slot: number): string {
  if (!Number.isInteger(slot) || slot < 1 || slot > 9) {
    throw new Error(`Custom share slot must be 1..9, got ${slot}`);
  }
  return `share/hub/${kind}/${key}/c${slot}.jpg`;
}

/**
 * Public URL for an admin-uploaded hub share image. Returns null if the Supabase
 * URL env var isn't set.
 */
export function getCustomShareImageUrl(kind: string, key: string, slot: number): string | null {
  const supabaseUrl = getSupabaseUrl();
  if (!supabaseUrl || !kind || !key) return null;
  const path = getCustomShareImagePath(kind, key, slot);
  return `${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/${path}`;
}

/**
 * The path inside the storage bucket, but only when `url` names an object under
 * `prefix`. Returns null otherwise — which is what makes it safe to hand to a
 * `storage.remove()`.
 *
 * The hub's upload route deletes through this: a slot's row carries the url it was
 * actually written with, and a nomination row backfilled from the retired dialog
 * still points at `share/guest/...`. The route may only delete objects it minted
 * (`share/hub/`); deriving a path from the ref instead could remove a live image
 * it never wrote.
 */
export function bucketPathIfUnder(
  url: string | null | undefined,
  prefix: string,
  bucket: string = BUCKET_NAME
): string | null {
  if (!url) return null;
  const marker = `/${bucket}/`;
  const index = url.indexOf(marker);
  const path = index >= 0 ? url.slice(index + marker.length) : url;
  return path.startsWith(prefix) ? path : null;
}
