import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import { readFile, unlink } from "node:fs/promises";
import { requireHubAccess } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  getCustomShareImagePath,
  getCustomShareImageUrl,
  bucketPathIfUnder,
} from "@/lib/share-templates/storage";
import {
  findCustomTemplateRow,
  upsertCustomTemplateRow,
  deleteCustomTemplateRow,
} from "@/lib/share-templates/customTemplatesDb";
import { parseEntityRef, resolveStorageKey, managedPodcastId } from "@/lib/api/hub/entityRef";
import type { ApiResponse } from "@/types/api";

/**
 * PUT    /api/v2/admin/hub/uploads/[slot]?kind=&podcast=&profile=   (multipart)
 * DELETE /api/v2/admin/hub/uploads/[slot]?kind=&podcast=&profile=
 *
 * The nomination page's nine custom images: the one admin upload path for share
 * images. Every generated card is drawn on the server by `services/shareCards`;
 * these are images an admin made elsewhere, kept outside the share-image registry
 * (docs/features/share-cards/architecture.md). Nomination pages only: theirs is
 * the only og:image chain that reads a custom slot (`SHARE_PAGES.*.customSlots`).
 *
 * AN HTTP ROUTE, NOT A SERVER ACTION, on purpose: the body is a multipart file of
 * up to 5 MB, and a Server Action's body is capped at 1 MB for every action unless
 * `serverActions.bodySizeLimit` is raised app-wide. Only the hub island calls it.
 *
 * Three things it does, each for a reason:
 *
 * REFS RIDE THE QUERY STRING, not the body, because a PUT's body IS the file.
 *
 * THE STORAGE KEY IS RESOLVED FROM THE DB. It is a path; a caller-supplied one
 * would let an admin write into another page's folder. A ref naming a row that
 * does not exist answers 404 rather than building a path out of `undefined`.
 *
 * DELETE REMOVES THE OBJECT AT THE ROW'S OWN URL, and only when that url is under
 * `share/hub/`. Nomination rows backfilled from the legacy table point at the old
 * `share/guest/...` path, which other surfaces still resolve, so deriving a path
 * from the ref would either miss the real object or delete a live one.
 */

export const config = {
  api: {
    bodyParser: false, // formidable needs the raw body
  },
};

const BUCKET = "seo-images";
const HUB_PREFIX = "share/hub/";
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * formidable writes the upload to a temp file and does not remove it. Every path
 * out of here — success, an oversize read, a storage failure — has to drop it, or
 * a serverless container accumulates 5MB images until its disk fills. Cleanup is
 * best-effort: a file we cannot unlink must not fail an upload that worked.
 */
async function readFileAndCleanUp(filepath: string): Promise<Buffer> {
  try {
    return await readFile(filepath);
  } finally {
    await unlink(filepath).catch(() => {});
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => managedPodcastId(parseEntityRef(req, "query")),
    allowedMethods: ["PUT", "DELETE"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const slot = Number(Array.isArray(req.query.slot) ? req.query.slot[0] : req.query.slot);
  if (!Number.isInteger(slot) || slot < 1 || slot > 9) {
    return res.status(400).json(errorResponse("bad_request", "That is not one of the nine card slots."));
  }

  const ref = parseEntityRef(req, "query");
  if (!ref) {
    return res.status(400).json(errorResponse("bad_request", "That page could not be identified. Reload and try again."));
  }
  if (ref.kind !== "nomination") {
    return res.status(400).json(errorResponse("nomination_only", "Custom images are for nomination pages only."));
  }
  const rowRef = { kind: ref.kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null };

  if (req.method === "DELETE") {
    try {
      const { data: row, error: findError } = await findCustomTemplateRow(gate.serviceClient, rowRef, slot);
      if (findError) {
        console.error("[admin/hub/uploads] row read failed:", findError);
        return res.status(500).json(errorResponse("save_failed", "That slot could not be cleared. Try again."));
      }

      // Best-effort, and only for paths we minted (see the header).
      const path = bucketPathIfUnder(row?.image_url, HUB_PREFIX, BUCKET);
      if (path) await gate.serviceClient.storage.from(BUCKET).remove([path]);

      const { error } = await deleteCustomTemplateRow(gate.serviceClient, rowRef, slot);
      if (error) {
        console.error("[admin/hub/uploads] delete failed:", error);
        return res.status(500).json(errorResponse("save_failed", "That slot could not be cleared. Try again."));
      }
      return res.status(200).json(successResponse({ deleted: true }, "Slot cleared."));
    } catch (error) {
      console.error("[admin/hub/uploads] DELETE error:", error);
      return res.status(500).json(errorResponse("save_failed", "That slot could not be cleared. Try again."));
    }
  }

  // ── PUT: multipart upload ────────────────────────────────────────────────
  const key = await resolveStorageKey(gate.serviceClient, ref);
  if (!key) {
    return res.status(404).json(errorResponse("not_found", "That page could not be found."));
  }

  const form = formidable({ maxFileSize: MAX_BYTES, multiples: false });
  const file = await new Promise<formidable.File | undefined>((resolve, reject) => {
    form.parse(req, (err, _fields, files) => {
      if (err) return reject(err);
      resolve((Array.isArray(files.file) ? files.file[0] : files.file) as formidable.File | undefined);
    });
  }).catch((err: Error & { code?: string }) => {
    console.error("[admin/hub/uploads] parse failed:", err);
    // Only formidable's OWN size guard is a 413. Every other parse failure (a
    // truncated stream, a malformed boundary) is a bad request, and reporting it
    // as "over the 5MB limit" sends someone off to shrink an image that was fine.
    if (err.code === "maxFileSizeExceeded") {
      res.status(413).json(errorResponse("too_large", "That image is over the 5MB limit."));
    } else {
      res.status(400).json(errorResponse("bad_request", "That upload could not be read."));
    }
    return undefined;
  });
  if (res.writableEnded) return;
  if (!file) {
    return res.status(400).json(errorResponse("bad_request", "No image was attached."));
  }

  const mime = file.mimetype || "";
  if (!ALLOWED_MIME.has(mime)) {
    return res.status(415).json(errorResponse("unsupported_type", "That file type is not supported. Use a PNG, JPEG or WebP."));
  }

  try {
    const bytes = await readFileAndCleanUp(file.filepath);
    if (bytes.byteLength > MAX_BYTES) {
      return res.status(413).json(errorResponse("too_large", "That image is over the 5MB limit."));
    }

    const path = getCustomShareImagePath(ref.kind, key, slot);
    const imageUrl = getCustomShareImageUrl(ref.kind, key, slot);
    if (!imageUrl) {
      console.error("[admin/hub/uploads] NEXT_PUBLIC_SUPABASE_URL is not configured");
      return res.status(500).json(errorResponse("upload_failed", "That upload did not go through. Try again."));
    }

    const { error: uploadError } = await gate.serviceClient.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: mime, upsert: true, cacheControl: "3600" });
    if (uploadError) {
      console.error("[admin/hub/uploads] storage upload failed:", uploadError);
      return res.status(500).json(errorResponse("upload_failed", "That upload did not go through. Try again."));
    }

    const { error: rowError } = await upsertCustomTemplateRow(gate.serviceClient, rowRef, slot, {
      image_url: imageUrl,
      bytes: bytes.byteLength,
      // Attribution. width/height stay null: the bytes are never decoded here, so
      // there is no honest dimension to record — see docs/tech-debt.md.
      created_by: gate.adminUserId,
    });
    if (rowError) {
      console.error("[admin/hub/uploads] row write failed:", rowError);
      return res.status(500).json(errorResponse("save_failed", "The image uploaded but the slot did not save. Try again."));
    }

    return res.status(200).json(successResponse({ slot, imageUrl }, "Slot uploaded."));
  } catch (error) {
    console.error("[admin/hub/uploads] PUT error:", error);
    return res.status(500).json(errorResponse("upload_failed", "That upload did not go through. Try again."));
  }
}
