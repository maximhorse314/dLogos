/**
 * Constants for the retired HTML share-card templates, used by the public read
 * + render routes (pages/api/v2/share-cards/templates) that are still live.
 */

/** URLs allowed anywhere inside a sanitized template (img src, anchors, etc.). */
export const ALLOWED_URI_REGEXP =
  /^(?:https?:|data:image\/[a-z]+;base64,|#|\/(?!\/))/i;

/** Supabase Storage bucket reused for admin share-card thumbnails. */
export const BUCKET_NAME = "seo-images";

/** Path prefix inside BUCKET_NAME for thumbnails. */
export const THUMB_PATH_PREFIX = "admin-share-cards/thumbs";
