/**
 * POST /api/v2/share-image/upload
 *
 * Receives a JPEG blob from the client (canvas-rendered share template)
 * and uploads it to Supabase Storage using the service role key.
 *
 * Body: multipart/form-data with fields:
 *   - file: JPEG blob
 *   - templateType: "guest" | "podcast" | "speaker" (default "guest")
 *   - podcastSlug: string (required for guest & podcast)
 *   - xHandle: string (required for guest & speaker)
 *   - templateParam: string — a per-fan card's own param (a hash or backer code)
 *
 * NEVER a stored registry card (`gd`/`gc`/…/`pd`/`sd`) or an admin custom slot
 * (`c1`..`c9`): those are a page's og:image, drawn on the server
 * (services/shareImages) or uploaded through the hub, and this route is public.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  getGuestShareImagePath,
  getPodcastShareImagePath,
  getSpeakerShareImagePath,
} from "@/lib/share-templates/storage";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { SHARE_CARD_KINDS, shareCardVariantForCode } from "@/lib/share-templates/registry";

/** A page's own og:image codes: not writable from this public route. */
function isReservedParam(param: string): boolean {
  const code = param.trim().toLowerCase();
  return /^c[1-9]$/.test(code) || SHARE_CARD_KINDS.some((kind) => shareCardVariantForCode(kind, code) !== null);
}

export const config = {
  api: {
    bodyParser: false,
  },
};

function parseForm(
  req: NextApiRequest
): Promise<{ fields: formidable.Fields; files: formidable.Files }> {
  const form = formidable({ maxFileSize: 2 * 1024 * 1024 });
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
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST"],
  });
  if (!securityCheck) return;

  try {
    const { fields, files } = await parseForm(req);

    const templateType = field(fields, "templateType") || "guest";
    const podcastSlug = field(fields, "podcastSlug");
    const xHandle = field(fields, "xHandle");
    const templateParam = field(fields, "templateParam");

    if (!templateParam) {
      return res.status(400).json(errorResponse("Missing required field: templateParam"));
    }
    if (isReservedParam(templateParam)) {
      return res.status(403).json(errorResponse("reserved_param", "That card can't be uploaded here."));
    }

    // Validate fields per template type
    if ((templateType === "guest" || templateType === "podcast") && !podcastSlug) {
      return res.status(400).json(errorResponse("Missing required field: podcastSlug"));
    }
    if ((templateType === "guest" || templateType === "speaker") && !xHandle) {
      return res.status(400).json(errorResponse("Missing required field: xHandle"));
    }

    const fileEntry = Array.isArray(files.file) ? files.file[0] : files.file;
    if (!fileEntry) {
      return res.status(400).json(errorResponse("Missing file upload"));
    }

    const fileBuffer = fs.readFileSync(fileEntry.filepath);
    fs.unlink(fileEntry.filepath, () => {});

    // Route to correct storage path
    let storagePath: string;
    if (templateType === "podcast") {
      storagePath = getPodcastShareImagePath(podcastSlug!, templateParam);
    } else if (templateType === "speaker") {
      storagePath = getSpeakerShareImagePath(xHandle!, templateParam);
    } else {
      storagePath = getGuestShareImagePath(podcastSlug!, xHandle!, templateParam);
    }

    const supabase = createBackendServiceRoleClient();
    const { error: uploadError } = await supabase.storage
      .from("seo-images")
      .upload(storagePath, fileBuffer, {
        contentType: "image/jpeg",
        upsert: true,
      });

    if (uploadError) {
      console.error("Share image upload error:", uploadError);
      return res.status(500).json(errorResponse("Failed to upload image"));
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicUrl = `${supabaseUrl}/storage/v1/object/public/seo-images/${storagePath}`;

    return res.status(200).json(successResponse({ url: publicUrl }));
  } catch (err) {
    console.error("Share image upload handler error:", err);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
