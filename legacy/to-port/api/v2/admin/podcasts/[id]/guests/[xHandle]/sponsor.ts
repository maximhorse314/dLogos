import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import type { ApiResponse } from "@/types/api";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { sortSponsorsByTier } from "@/lib/nomination/sponsorTiers";

export const config = {
  api: {
    bodyParser: false, // formidable needs raw body for PUT with logo upload
  },
};

const BUCKET = "seo-images";
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const MAX_BYTES = 2 * 1024 * 1024; // 2MB for logos

interface SponsorRow {
  id: string;
  podcast_id: string;
  x_handle: string;
  name: string;
  logo_url: string | null;
  link: string | null;
  accent_color: string | null;
  tagline: string | null;
  comment: string | null;
  metadata: Record<string, unknown> | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// A nomination can now have multiple sponsors. This endpoint manages them by
// row id: GET lists, PUT inserts (no id) or updates (id), DELETE removes by id.
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<SponsorRow | SponsorRow[] | { deleted: boolean }>>
) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET", "PUT", "DELETE"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const podcastId = String(req.query.id ?? "");
  // Normalize to @-prefixed lowercase (canonical storage format, see g29)
  const rawHandle = String(req.query.xHandle ?? "").replace(/^@/, "").toLowerCase();

  if (!podcastId) return res.status(400).json(errorResponse("podcastId required"));
  if (!rawHandle) return res.status(400).json(errorResponse("xHandle required"));
  const xHandle = `@${rawHandle}`;

  // GET: return all sponsors for this nomination, tier-ordered.
  if (req.method === "GET") {
    const { data, error } = await gate.serviceClient
      .from("nomination_sponsors")
      .select("*")
      .eq("podcast_id", podcastId)
      .eq("x_handle", xHandle);
    if (error) {
      console.error("[admin/podcasts/[id]/guests/[xHandle]/sponsor] sponsors fetch failed", error);
      return res.status(500).json(errorResponse("sponsors_fetch_failed", "Couldn't load sponsors. Please try again."));
    }
    return res.status(200).json(successResponse(sortSponsorsByTier((data ?? []) as SponsorRow[])));
  }

  // DELETE: remove a single sponsor by id (?sponsorId=...).
  if (req.method === "DELETE") {
    const sponsorId = String(req.query.sponsorId ?? "");
    if (!sponsorId) return res.status(400).json(errorResponse("sponsorId required"));

    const { data: existing } = await gate.serviceClient
      .from("nomination_sponsors")
      .select("logo_url")
      .eq("id", sponsorId)
      .eq("podcast_id", podcastId)
      .maybeSingle();

    // Best-effort storage cleanup for self-hosted logos.
    const storagePath = existing?.logo_url ? extractStoragePath(existing.logo_url) : null;
    if (storagePath) {
      await gate.serviceClient.storage.from(BUCKET).remove([storagePath]);
    }

    const { error } = await gate.serviceClient
      .from("nomination_sponsors")
      .delete()
      .eq("id", sponsorId)
      .eq("podcast_id", podcastId);
    if (error) {
      console.error("[admin/podcasts/[id]/guests/[xHandle]/sponsor] sponsor delete failed", error);
      return res.status(500).json(errorResponse("sponsor_delete_failed", "Couldn't delete the sponsor. Please try again."));
    }
    return res.status(200).json(successResponse({ deleted: true }));
  }

  // PUT: insert (no id) or update (id) a sponsor (multipart, optional logo file).
  const form = formidable({ maxFileSize: MAX_BYTES, multiples: false });

  const { fields, file } = await new Promise<{
    fields: formidable.Fields;
    file: formidable.File | undefined;
  }>((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) return reject(err);
      const f = (Array.isArray(files.logo) ? files.logo[0] : files.logo) as
        | formidable.File
        | undefined;
      resolve({ fields, file: f });
    });
  }).catch((err: Error) => {
    console.error("[admin/podcasts/[id]/guests/[xHandle]/sponsor] upload invalid", err);
    res.status(413).json(errorResponse("upload_invalid", "The upload is too large or couldn't be read."));
    return { fields: {} as formidable.Fields, file: undefined };
  });

  if (res.writableEnded) return;

  const sponsorId = firstField(fields.id);
  const name = firstField(fields.name);
  if (!sponsorId && !name) {
    return res.status(400).json(errorResponse("name is required to create a sponsor"));
  }

  // Optional logo: explicit logo_url, or an uploaded file we store ourselves.
  let logoUrl = firstField(fields.logo_url);
  if (file) {
    const mime = file.mimetype || "";
    if (!ALLOWED_MIME.has(mime)) {
      return res.status(415).json(errorResponse(`Unsupported MIME: ${mime}`));
    }
    const bytes = await readFile(file.filepath);
    if (bytes.byteLength > MAX_BYTES) {
      return res.status(413).json(errorResponse("Logo too large (>2MB)"));
    }

    const { data: podcast } = await gate.serviceClient
      .from("podcasts")
      .select("slug")
      .eq("id", podcastId)
      .maybeSingle();
    if (!podcast?.slug) return res.status(404).json(errorResponse("Podcast not found"));

    const ext = mime.split("/")[1] === "jpeg" ? "jpg" : mime.split("/")[1];
    // Unique per sponsor so multiple sponsors per nomination don't collide.
    const path = `sponsors/${podcast.slug}/${rawHandle}-${randomUUID()}.${ext}`;

    const { error: uploadErr } = await gate.serviceClient.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: mime, upsert: true, cacheControl: "3600" });
    if (uploadErr) {
      console.error("[admin/podcasts/[id]/guests/[xHandle]/sponsor] sponsor logo upload failed", uploadErr);
      return res.status(500).json(errorResponse("sponsor_logo_upload_failed", "Couldn't upload the sponsor logo. Please try again."));
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    logoUrl = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${path}`;
  }

  // Build metadata from an optional JSON blob plus a convenience `tier` field.
  let metadata: Record<string, unknown> | undefined;
  const metaRaw = firstField(fields.metadata);
  const tier = firstField(fields.tier);
  if (metaRaw || tier) {
    let parsed: Record<string, unknown> = {};
    if (metaRaw) {
      try {
        parsed = JSON.parse(metaRaw) as Record<string, unknown>;
      } catch {
        return res.status(400).json(errorResponse("metadata must be valid JSON"));
      }
    }
    if (tier) parsed.tier = tier;
    metadata = parsed;
  }

  const sortOrderRaw = firstField(fields.sort_order);
  const writable = {
    ...(name !== undefined ? { name } : {}),
    ...(logoUrl !== undefined ? { logo_url: logoUrl || null } : {}),
    ...(fields.link !== undefined ? { link: firstField(fields.link) || null } : {}),
    ...(fields.accent_color !== undefined
      ? { accent_color: firstField(fields.accent_color) || null }
      : {}),
    ...(fields.tagline !== undefined ? { tagline: firstField(fields.tagline) || null } : {}),
    ...(fields.comment !== undefined ? { comment: firstField(fields.comment) || null } : {}),
    ...(metadata !== undefined ? { metadata } : {}),
    ...(sortOrderRaw !== undefined ? { sort_order: Number(sortOrderRaw) || 0 } : {}),
  };

  if (sponsorId) {
    const { data, error } = await gate.serviceClient
      .from("nomination_sponsors")
      .update(writable)
      .eq("id", sponsorId)
      .eq("podcast_id", podcastId)
      .select("*")
      .single();
    if (error) {
      console.error("[admin/podcasts/[id]/guests/[xHandle]/sponsor] sponsor update failed", error);
      return res.status(500).json(errorResponse("sponsor_update_failed", "Couldn't update the sponsor. Please try again."));
    }
    return res.status(200).json(successResponse(data));
  }

  const { data, error } = await gate.serviceClient
    .from("nomination_sponsors")
    .insert({ podcast_id: podcastId, x_handle: xHandle, name: name!, ...writable })
    .select("*")
    .single();
  if (error) {
    console.error("[admin/podcasts/[id]/guests/[xHandle]/sponsor] sponsor create failed", error);
    return res.status(500).json(errorResponse("sponsor_create_failed", "Couldn't create the sponsor. Please try again."));
  }
  return res.status(200).json(successResponse(data));
}

// Extract storage path from a full Supabase public URL (for cleanup)
function extractStoragePath(url: string): string | null {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return url.slice(idx + marker.length);
}

function firstField(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}
