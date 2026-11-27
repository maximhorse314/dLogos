/** A type we recognise from the stored bytes (`sniff.ts`), never from what the browser claimed. */
export type SniffedMime =
  | "image/png"
  | "image/jpeg"
  | "image/gif"
  | "image/webp"
  | "application/pdf"
  | "audio/webm"
  | "audio/ogg"
  | "audio/mp4"
  | "audio/wav"
  | "audio/mpeg";

/**
 * The limits of one kind of upload. Data, not a mode: the core functions read it, the feature's
 * variant fixes it (`UPLOAD_POLICIES`).
 */
export interface UploadPolicy {
  /** Folder in the staging bucket, and in the destination bucket once confirmed. */
  folder: string;
  maxBytes: number;
  maxFiles: number;
  types: readonly SniffedMime[];
}

/** An upload that is kept: confirmed into `bucket` (`confirmUploads`). One that is used once and deleted has none (`takeUpload`). */
export interface KeptUploadPolicy extends UploadPolicy {
  /** Where a confirmed upload lives. */
  bucket: string;
}

/** What the browser says about a file before uploading it: checked early, re-checked on the bytes. */
export interface ClaimedFile {
  size: number;
  type: string;
}

/** One signed upload: the browser PUTs the bytes to `signedUrl` (or `uploadToSignedUrl(path, token)`). */
export interface UploadSlot {
  path: string;
  token: string;
  signedUrl: string;
}

/** A confirmed upload in its destination bucket. */
export interface StoredUpload {
  path: string;
  url: string;
  mime: SniffedMime;
  bytes: number;
}
