// DEPRECATED (architecture v2, 2026-10-12): replaced by the Admin Hub's share-card routes (/api/v2/admin/hub/uploads, /carousel). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import { readFile } from "node:fs/promises";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { requireAdmin } from "@/lib/api/adminGate";
import {
  getNominationCustomShareImagePath,
  getNominationCustomShareImageUrl,
  bucketPathIfUnder,
} from "@/lib/share-templates/storage";
import {
  findCustomTemplateRow,
  upsertCustomTemplateRow,
  deleteCustomTemplateRow,
  resolveNomineeProfileId,
  type CustomTemplateRef,
} from "@/lib/share-templates/customTemplatesDb";

/**
 * The LEGACY per-nomination slot upload, kept at its old URL for the old admin
 * dialog and repointed at `custom_share_templates` (phase 4 deletes the dialog).
 * Both write paths must land on ONE row, or an image uploaded through the hub is
 * invisible to the dialog and vice versa.
 *
 * WHAT CHANGED: the ROW is now keyed on the nominee's profile id, resolved from
 * the handle, and a NEW upload's storage path is keyed on the nominee's SLUG —
 * matching the `gd`/`gc`/`gt`/`gr`/`gh` tone images, which already prefer slug
 * over handle (`ShareCardsSection`'s `seoToneUrl`). WHAT DID NOT change: the
 * `share/guest/<key>/<handle-or-slug>/c<slot>.jpg` NAMESPACE, because the row's
 * stored `image_url` is what every reader resolves and rewriting live objects to
 * a new namespace would break the cards already out in the wild. A nominee with
 * no slug on file falls back to the handle, same as before.
 *
 * DELETE therefore removes the object named by the ROW's own url, and only when
 * it sits under `share/guest/` — a hub-uploaded row points at `share/hub/`, whose
 * lifecycle the hub owns. The mirror of that rule lives in the hub's own uploads
 * route, so a slot cleared from the "wrong" surface leaves one orphaned object
 * rather than deleting something still in use. Accepted, and documented.
 */

export const config = {
  api: {
    bodyParser: false, // formidable needs raw body
  },
};

const BUCKET = "seo-images";
const LEGACY_PREFIX = "share/guest/";
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

interface UploadResult {
  slot: number;
  image_url: string;
  width: number | null;
  height: number | null;
  bytes: number;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<UploadResult | { deleted: boolean }>>
) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["PUT", "DELETE"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const podcastId = String(req.query.id ?? "");
  const xHandleRaw = String(req.query.xHandle ?? "").replace(/^@/, "").toLowerCase();
  const slot = Number(req.query.slot);

  if (!podcastId) return res.status(400).json(errorResponse("bad_request", "That podcast could not be identified."));
  if (!xHandleRaw) return res.status(400).json(errorResponse("bad_request", "That nominee could not be identified."));
  if (!Number.isInteger(slot) || slot < 1 || slot > 9) {
    return res.status(400).json(errorResponse("bad_request", "That is not one of the nine card slots."));
  }

  // Resolve slug for storage path.
  const { data: podcast, error: podcastErr } = await gate.serviceClient
    .from("podcasts")
    .select("slug")
    .eq("id", podcastId)
    .maybeSingle();
  if (podcastErr) {
    console.error("[admin/share-templates/slot] podcast lookup failed:", podcastErr);
    return res.status(500).json(errorResponse("read_failed", "That page could not be loaded. Try again."));
  }
  if (!podcast?.slug) return res.status(404).json(errorResponse("podcast_not_found", "That podcast is not on file."));

  const { id: profileId, error: profileErr } = await resolveNomineeProfileId(gate.serviceClient, xHandleRaw);
  if (profileErr) {
    console.error("[admin/share-templates/slot] nominee lookup failed:", profileErr);
    return res.status(500).json(errorResponse("read_failed", "That nominee could not be loaded. Try again."));
  }
  if (!profileId) return res.status(404).json(errorResponse("nominee_not_found", "That nominee is not on file."));

  // The storage KEY for a NEW upload: the nominee's slug, same preference the
  // tone images already apply. A miss (no slug on file) falls back to the
  // handle rather than failing the upload.
  const { data: profileRow, error: slugErr } = await gate.serviceClient
    .from("profiles")
    .select("slug")
    .eq("id", profileId)
    .maybeSingle();
  if (slugErr) {
    console.error("[admin/share-templates/slot] slug lookup failed:", slugErr);
    return res.status(500).json(errorResponse("read_failed", "That nominee could not be loaded. Try again."));
  }
  const storageKey = (profileRow as { slug?: string | null } | null)?.slug || xHandleRaw;

  const ref: CustomTemplateRef = { kind: "nomination", podcastId, profileId };

  if (req.method === "DELETE") {
    const { data: row, error: findErr } = await findCustomTemplateRow(gate.serviceClient, ref, slot);
    if (findErr) {
      console.error("[admin/share-templates/slot] row read failed:", findErr);
      return res.status(500).json(errorResponse("save_failed", "That slot could not be cleared. Try again."));
    }

    // Best-effort, and only for paths this route owns (see the header).
    const path = bucketPathIfUnder(row?.image_url, LEGACY_PREFIX, BUCKET);
    if (path) await gate.serviceClient.storage.from(BUCKET).remove([path]);

    const { error: rowErr } = await deleteCustomTemplateRow(gate.serviceClient, ref, slot);
    if (rowErr) {
      console.error("[admin/share-templates/slot] delete failed:", rowErr);
      return res.status(500).json(errorResponse("save_failed", "That slot could not be cleared. Try again."));
    }
    return res.status(200).json(successResponse({ deleted: true }, "Slot cleared."));
  }

  // PUT — multipart upload
  const form = formidable({ maxFileSize: MAX_BYTES, multiples: false });
  const file: formidable.File | undefined = await new Promise<formidable.File | undefined>((resolve, reject) => {
    form.parse(req, (err, _fields, files) => {
      if (err) return reject(err);
      const f = (Array.isArray(files.file) ? files.file[0] : files.file) as formidable.File | undefined;
      resolve(f);
    });
  }).catch((err: Error) => {
    console.error("[admin/share-templates/slot] parse failed:", err);
    res.status(413).json(errorResponse("too_large", "That image is over the 5MB limit."));
    return undefined;
  });
  if (!file) {
    if (!res.writableEnded) res.status(400).json(errorResponse("bad_request", "No image was attached."));
    return;
  }

  const mime = file.mimetype || "";
  if (!ALLOWED_MIME.has(mime)) {
    return res.status(415).json(errorResponse("unsupported_type", "That file type is not supported. Use a PNG, JPEG or WebP."));
  }

  const bytes = await readFile(file.filepath);
  if (bytes.byteLength > MAX_BYTES) {
    return res.status(413).json(errorResponse("too_large", "That image is over the 5MB limit."));
  }

  const path = getNominationCustomShareImagePath(podcast.slug, storageKey, slot);
  const { error: uploadErr } = await gate.serviceClient.storage
    .from(BUCKET)
    .upload(path, bytes, {
      contentType: mime,
      upsert: true,
      cacheControl: "3600",
    });
  if (uploadErr) {
    console.error("[admin/share-templates/slot] storage upload failed:", uploadErr);
    return res.status(500).json(errorResponse("upload_failed", "That upload did not go through. Try again."));
  }

  const image_url = getNominationCustomShareImageUrl(podcast.slug, storageKey, slot);
  if (!image_url) {
    console.error("[admin/share-templates/slot] NEXT_PUBLIC_SUPABASE_URL is not configured");
    return res.status(500).json(errorResponse("upload_failed", "That upload did not go through. Try again."));
  }

  const { error: upsertErr } = await upsertCustomTemplateRow(gate.serviceClient, ref, slot, {
    image_url,
    bytes: bytes.byteLength,
    // Attribution. width/height stay null: the bytes are never decoded here, so
    // there is no honest dimension to record — see docs/tech-debt.md.
    created_by: gate.adminUserId,
  });
  if (upsertErr) {
    console.error("[admin/share-templates/slot] row write failed:", upsertErr);
    return res.status(500).json(errorResponse("save_failed", "The image uploaded but the slot did not save. Try again."));
  }

  return res.status(200).json(
    successResponse({ slot, image_url, width: null, height: null, bytes: bytes.byteLength }, "Slot uploaded.")
  );
}
