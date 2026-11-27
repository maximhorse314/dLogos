import type { KeptUploadPolicy, UploadPolicy } from "./types";

/**
 * Every unconfirmed upload waits here: a PRIVATE bucket, so bytes nobody has checked are never
 * served from our storage. Confirming moves an object out; anything left is swept after a day.
 * Engineer step: create it (private, file_size_limit = the largest `maxBytes`, allowed_mime_types =
 * the union of `types`). See the uploads design.
 */
export const UPLOAD_STAGING_BUCKET = "uploads-pending";

/** How long an unconfirmed upload may wait before the sweep deletes it. */
export const STAGING_TTL_DAYS = 1;

/** One entry per kind of upload. A new upload is an entry here plus its feature's two functions. */
export const UPLOAD_POLICIES = {
  feedbackAttachment: {
    folder: "feedback",
    bucket: "feedback-attachments",
    maxBytes: 10 * 1024 * 1024,
    maxFiles: 5,
    types: ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"],
  },
  /** The Admin Hub's nine custom card images on a nomination page (public: they are og:images). */
  hubImage: {
    folder: "hub",
    bucket: "seo-images",
    maxBytes: 5 * 1024 * 1024,
    maxFiles: 1,
    types: ["image/png", "image/jpeg", "image/webp"],
  },
  /** A recording's audio-only take, sent to the transcriber and deleted (services/media). */
  transcriptionAudio: {
    folder: "transcribe",
    maxBytes: 25 * 1024 * 1024,
    maxFiles: 1,
    types: ["audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg"],
  },
} as const satisfies Record<string, UploadPolicy | KeptUploadPolicy>;
