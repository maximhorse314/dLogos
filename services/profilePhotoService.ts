/**
 * Copies people's photos into our own bucket, so a link we don't control can't
 * rot out from under a profile. See constants/xPhoto.ts for why X photos in
 * particular must never be saved as X's own link.
 *
 * Also ops-runner's one door to Storage for other objects (`storePrivateObject`:
 * the podcast index's raw transcripts), since ops-runner holds no Supabase client.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { X_PHOTO_BUCKET, parseXPhotoUrl, xPhotoSourceUrls, xPhotoStoragePath } from "@/constants/xPhoto";

const IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8000;

type UploadOptions = { contentType: string; upsert: boolean; cacheControl?: string };

/**
 * Try each URL in order: fetch it server-side, accept only a JPEG/PNG/WebP
 * under 5 MB, and upload the first one that qualifies to `${pathFor(ext)}` in
 * the photo bucket. Returns the public URL, or null when nothing qualifies.
 */
async function storeFirst(
  sb: SupabaseClient,
  candidateUrls: string[],
  pathFor: (ext: string) => string,
  cacheControl?: string,
): Promise<string | null> {
  for (const url of candidateUrls) {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!resp.ok) continue;
      const mime = resp.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
      const ext = IMAGE_MIME_EXT[mime];
      if (!ext) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.byteLength > IMAGE_MAX_BYTES) continue;
      const storagePath = pathFor(ext);
      const options: UploadOptions = { contentType: mime, upsert: true };
      if (cacheControl) options.cacheControl = cacheControl;
      const { error } = await sb.storage.from(X_PHOTO_BUCKET).upload(storagePath, buf, options);
      if (error) continue;
      return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${X_PHOTO_BUCKET}/${storagePath}`;
    } catch {
      continue;
    }
  }
  return null;
}

/** Store the first usable image among `candidateUrls` at `${pathStem}.{ext}`. */
export function storeFirstImage(
  sb: SupabaseClient,
  candidateUrls: string[],
  pathStem: string,
): Promise<string | null> {
  return storeFirst(sb, candidateUrls, (ext) => `${pathStem}.${ext}`);
}

/**
 * Store the first usable image among `urls` at `${pathStem}.{ext}` in our photo bucket, on the
 * service-role Storage client: the public URL, or null when none qualifies or Storage fails.
 */
export async function storeProfilePhoto({ urls, pathStem }: { urls: string[]; pathStem: string }): Promise<string | null> {
  try {
    return await storeFirst(createBackendServiceRoleClient(), urls, (ext) => `${pathStem}.${ext}`);
  } catch {
    return null;
  }
}

/**
 * The link to save for a photo that may be X's own. An X photo comes back as our
 * stored copy; anything else, or an X photo that can't be copied right now,
 * comes back unchanged so the caller's save goes ahead exactly as before.
 *
 * Callers pass whatever they were about to write into `image_url`.
 */
export async function storeXPhoto(
  url: string | null | undefined,
  sb?: SupabaseClient,
): Promise<string | null> {
  const photo = parseXPhotoUrl(url);
  if (!photo || !url) return url ?? null;
  try {
    const client = sb ?? createBackendServiceRoleClient();
    // A year: the object is keyed on X's photo id, which never names a different image.
    const stored = await storeFirst(client, xPhotoSourceUrls(url), (ext) => xPhotoStoragePath(photo, ext), "31536000");
    return stored ?? url;
  } catch {
    return url;
  }
}

/**
 * Puts `bytes` at `path` in a private `bucket` (replacing what is there) on the service-role Storage
 * client. Throws when Storage refuses.
 */
export async function storePrivateObject({ bucket, path, bytes, contentType }: { bucket: string; path: string; bytes: Buffer; contentType: string }): Promise<void> {
  const { error } = await createBackendServiceRoleClient().storage.from(bucket).upload(path, bytes, { contentType, upsert: true });
  if (error) throw new Error(`[storage] upload to ${bucket} failed`, { cause: error });
}
