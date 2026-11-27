import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import { randomUUID } from "node:crypto";
import { readFile, unlink } from "node:fs/promises";
import { requireAdmin } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { getComposerCardPath, getComposerCardUrl } from "@/lib/share-templates/storage";
import type { ApiResponse } from "@/types/api";

/**
 * POST /api/v2/admin/hub/card-upload   (multipart, field `file`)
 *
 * The composer renders its card in the BROWSER, so what it holds is a blob URL:
 * a handle into that one tab's memory. The poster runs on a droplet and X
 * fetches the image itself, so a post carrying a blob URL would go out with no
 * card and nothing would say why. This route is the one step that turns those
 * bytes into a public object.
 *
 * ADDRESSED BY A FRESH ID, not by the page. The nine custom slots
 * (`uploads/[slot]`) belong to a page and are meant to be replaced; a composer
 * card belongs to ONE post, and reusing a path would rewrite the image on a post
 * that already went out. Nothing here is deleted either: the history row keeps
 * pointing at the card that went with it.
 *
 * NO DB ROW. The card's only record is the `milestone_posts.card_url` the post
 * itself carries, written by the worker.
 */

export const config = {
  api: {
    bodyParser: false, // formidable needs the raw body
  },
};

const BUCKET = "seo-images";
/** The canvas exports JPEG; PNG and WebP are accepted so a hand-picked card is not refused. */
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * formidable writes the upload to a temp file and does not remove it. Every path
 * out of here has to drop it, or a serverless container accumulates images until
 * its disk fills. Cleanup is best-effort: a file we cannot unlink must not fail
 * an upload that worked.
 */
async function readFileAndCleanUp(filepath: string): Promise<Buffer> {
  try {
    return await readFile(filepath);
  } finally {
    await unlink(filepath).catch(() => {});
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const form = formidable({ maxFileSize: MAX_BYTES, multiples: false });
  const file = await new Promise<formidable.File | undefined>((resolve, reject) => {
    form.parse(req, (err, _fields, files) => {
      if (err) return reject(err);
      resolve((Array.isArray(files.file) ? files.file[0] : files.file) as formidable.File | undefined);
    });
  }).catch((err: Error & { code?: string }) => {
    console.error("[admin/hub/card-upload] parse failed:", err);
    // Only formidable's OWN size guard is a 413. Every other parse failure is a
    // bad request, and reporting it as "over the 5MB limit" sends someone off to
    // shrink a card that was fine.
    if (err.code === "maxFileSizeExceeded") {
      res.status(413).json(errorResponse("too_large", "That card is over the 5MB limit."));
    } else {
      res.status(400).json(errorResponse("bad_request", "That card could not be read."));
    }
    return undefined;
  });
  if (res.writableEnded) return;
  if (!file) {
    return res.status(400).json(errorResponse("bad_request", "No card was attached."));
  }

  const mime = file.mimetype || "";
  const ext = EXT_BY_MIME[mime];
  if (!ext) {
    return res
      .status(415)
      .json(errorResponse("unsupported_type", "That file type is not supported. Use a PNG, JPEG or WebP."));
  }

  try {
    const bytes = await readFileAndCleanUp(file.filepath);
    if (bytes.byteLength > MAX_BYTES) {
      return res.status(413).json(errorResponse("too_large", "That card is over the 5MB limit."));
    }

    const id = randomUUID();
    const path = getComposerCardPath(id, ext);
    const url = getComposerCardUrl(id, ext);
    if (!url) {
      console.error("[admin/hub/card-upload] NEXT_PUBLIC_SUPABASE_URL is not configured");
      return res.status(500).json(errorResponse("upload_failed", "That card did not upload. Try again."));
    }

    // `upsert` on a fresh uuid can only ever be a first write; it is set so a
    // retry of the same request cannot 409 on an object it wrote itself.
    const { error: uploadError } = await gate.serviceClient.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: mime, upsert: true, cacheControl: "3600" });
    if (uploadError) {
      // The driver's own text stays in the log; the envelope's `error` crosses
      // the network.
      console.error("[admin/hub/card-upload] storage upload failed:", uploadError);
      return res.status(500).json(errorResponse("upload_failed", "That card did not upload. Try again."));
    }

    return res.status(200).json(successResponse({ url }, "Card uploaded."));
  } catch (error) {
    console.error("[admin/hub/card-upload] POST error:", error);
    return res.status(500).json(errorResponse("upload_failed", "That card did not upload. Try again."));
  }
}
