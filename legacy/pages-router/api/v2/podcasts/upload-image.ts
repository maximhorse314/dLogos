/**
 * POST /api/v2/podcasts/upload-image
 *
 * Receives an image file from the client and uploads it to Supabase Storage,
 * then updates the podcast's image_url in the database.
 *
 * Body: multipart/form-data with fields:
 *   - file: image file (any image type)
 *   - podcastId: string (UUID of the podcast)
 *
 * Requires: admin authentication (dlogos.xyz email)
 */

import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient, createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { isDLogosEmail } from "@/utils/utils";

export const config = {
  api: {
    bodyParser: false,
  },
};

function parseForm(
  req: NextApiRequest
): Promise<{ fields: formidable.Fields; files: formidable.Files }> {
  const form = formidable({ maxFileSize: 5 * 1024 * 1024 }); // 5MB limit
  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) reject(err);
      else resolve({ fields, files });
    });
  });
}

function field(fields: formidable.Fields, name: string): string | undefined {
  const v = fields[name];
  return Array.isArray(v) ? v[0] : v;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Require admin
  const user = await getBackendSupabaseUser(req);
  if (!user?.email || !isDLogosEmail(user.email)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  try {
    const { fields, files } = await parseForm(req);

    const podcastId = field(fields, "podcastId");
    if (!podcastId) {
      return res.status(400).json(errorResponse("Missing required field: podcastId"));
    }

    const fileEntry = Array.isArray(files.file) ? files.file[0] : files.file;
    if (!fileEntry) {
      return res.status(400).json(errorResponse("Missing file upload"));
    }

    const mimeType = fileEntry.mimetype || "image/jpeg";
    const ext = mimeType.includes("png") ? "png" : mimeType.includes("gif") ? "gif" : mimeType.includes("webp") ? "webp" : "jpg";
    const storagePath = `podcast-images/${podcastId}/cover.${ext}`;

    const fileBuffer = fs.readFileSync(fileEntry.filepath);
    fs.unlink(fileEntry.filepath, () => {});

    const serviceClient = createBackendServiceRoleClient();
    const { error: uploadError } = await serviceClient.storage
      .from("seo-images")
      .upload(storagePath, fileBuffer, {
        contentType: mimeType,
        upsert: true,
      });

    if (uploadError) {
      console.error("Podcast image upload error:", uploadError);
      return res.status(500).json(errorResponse("Failed to upload image"));
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicUrl = `${supabaseUrl}/storage/v1/object/public/seo-images/${storagePath}`;

    // Update the podcast image_url in the database
    const supabase = createBackendSupabaseClient(req);
    const { error: updateError } = await supabase
      .from("podcasts")
      .update({ image_url: publicUrl })
      .eq("id", podcastId);

    if (updateError) {
      console.error("Podcast image_url update error:", updateError);
      return res.status(500).json(errorResponse("Image uploaded but failed to update podcast record"));
    }

    return res.status(200).json(successResponse({ url: publicUrl }));
  } catch (err) {
    console.error("Podcast image upload handler error:", err);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
