// pages/api/v2/admin/speakers/[xHandle]/photo.ts
//
// POST multipart/form-data { file: image }
// 1. Resolves the target profile by slug-or-handle (resolveNomineeIdentifier —
//    same resolver the nomination routes use), so this also works for X-less
//    speakers. Uploads to speaker-profile-images/{slug}.{ext}.
// 2. Updates profiles.image_url for the resolved profile; creates a reserved
//    row if none exists AND the identifier is handle-shaped (slugs are always
//    machine-generated, never user-typed, so a slug miss is a genuine 404).
// 3. Deletes stale canvas-rendered share images from seo-images so they
//    re-render — keyed on the profile's slug (canonical), plus its legacy
//    x_handle-keyed path too if it has one and it differs, so nothing
//    generated under the old handle-only scheme can surface as stale.
// Requires admin (dlogos.xyz email).

import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import {
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";
import { resolveNomineeIdentifier, type NomineeProfile } from "@/admin-legacy/services/nomineeProfileService";

export const config = {
  api: { bodyParser: false },
};

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
/** Every stored nomination code, from the registry. */
// The nomination cards' old storage codes (shareCardCodes("nomination") before the one share registry).
const TONES = ["gd", "gc", "gt", "gr", "gh"];

function parseForm(
  req: NextApiRequest,
): Promise<{ fields: formidable.Fields; files: formidable.Files }> {
  const form = formidable({ maxFileSize: 5 * 1024 * 1024 });
  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) reject(err);
      else resolve({ fields, files });
    });
  });
}

function extFromMime(mime: string): string {
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  return "jpg";
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const user = await getBackendSupabaseUser(req);
  if (!user?.email || !isDLogosEmail(user.email)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  const rawIdentifier = req.query.xHandle;
  const identifierParam = Array.isArray(rawIdentifier) ? rawIdentifier[0] : rawIdentifier;
  if (!identifierParam) {
    return res.status(400).json(errorResponse("Missing identifier"));
  }

  try {
    const { fields, files } = await parseForm(req);
    const fileEntry = Array.isArray(files.file) ? files.file[0] : files.file;
    const formNameField = Array.isArray(fields.name) ? fields.name[0] : fields.name;
    if (!fileEntry) {
      return res.status(400).json(errorResponse("Missing file upload"));
    }
    const mime = fileEntry.mimetype || "image/jpeg";
    if (!ALLOWED_MIME.has(mime)) {
      return res.status(400).json(errorResponse(`Unsupported MIME: ${mime}`));
    }
    const ext = extFromMime(mime);

    const service = createBackendServiceRoleClient();

    // Resolve the target profile by slug (canonical) or legacy x_handle —
    // same resolver the nomination routes use, so this works for X-less
    // speakers too.
    let nomineeProfile = await resolveNomineeIdentifier(identifierParam);
    if (!nomineeProfile) {
      // No existing profile. Slugs are always machine-generated (never
      // user-typed — see resolveNomineeIdentifier's own doc comment), so a
      // miss here can only be a brand-new X handle with no profile row yet.
      // Preserve the original "first photo upload creates the profile" flow.
      const handle = identifierParam.replace(/^@/, "").toLowerCase();
      const handleWithAt = formatTwitterHandle(handle);
      if (!handleWithAt) {
        return res.status(404).json(errorResponse("Speaker not found"));
      }
      const fallbackName = (typeof formNameField === "string" && formNameField.trim()) || handle;
      const { data: inserted, error: insertError } = await service
        .from("profiles")
        .insert({
          x_handle: handleWithAt.toLowerCase(),
          first_name: fallbackName,
          profile_type: "reserved",
          node_type: "kol",
        })
        .select("id, slug, first_name, last_name, x_handle, bio, image_url, profile_type, node_type, x_follower_count")
        .single();
      if (insertError || !inserted) {
        console.error("profiles insert error:", insertError);
        return res.status(500).json(errorResponse("Failed to create speaker profile"));
      }
      nomineeProfile = inserted as NomineeProfile;
    }

    // Storage key: the profile's slug — every profile has one (including
    // X-less speakers), unlike x_handle.
    const storagePath = `${nomineeProfile.slug}.${ext}`;

    const fileBuffer = fs.readFileSync(fileEntry.filepath);
    fs.unlink(fileEntry.filepath, () => {});

    // 0. Ensure the speaker-profile-images bucket exists. The migration creates
    //    this bucket, but in environments where it hasn't been applied yet
    //    (e.g. fresh local DBs), self-heal by creating it on first upload.
    const { data: existingBucket } = await service.storage.getBucket(
      "speaker-profile-images",
    );
    if (!existingBucket) {
      const { error: createBucketError } = await service.storage.createBucket(
        "speaker-profile-images",
        { public: true },
      );
      if (createBucketError) {
        console.error("Speaker bucket create error:", createBucketError);
        return res.status(500).json(errorResponse("Failed to ensure storage bucket"));
      }
    }

    // 1. Upload to the new bucket
    const { error: uploadError } = await service.storage
      .from("speaker-profile-images")
      .upload(storagePath, fileBuffer, { contentType: mime, upsert: true });
    if (uploadError) {
      console.error("Speaker photo upload error:", uploadError);
      return res.status(500).json(errorResponse("Failed to upload image"));
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicUrl =
      `${supabaseUrl}/storage/v1/object/public/speaker-profile-images/${storagePath}`;

    // 2. Update profiles.image_url for the resolved profile (by id — no
    // ambiguity now that the profile is already resolved above).
    const { error: pUpdateError } = await service
      .from("profiles")
      .update({ image_url: publicUrl })
      .eq("id", nomineeProfile.id);
    if (pUpdateError) {
      console.error("profiles update error:", pUpdateError);
    }

    // 3. Build the list of stale rendered share images to delete from seo-images.
    // Source of truth for "where is this speaker nominated" is
    // nomination_signatures (one row per signature; we dedupe by podcast_id).
    // The legacy podcast_nomination table was dropped in 20251124174621.
    // Keyed by nominee_profile_id (FK) rather than x_handle so this also
    // catches nominations where the speaker was signed X-less.
    const slugKey = nomineeProfile.slug;
    const handleKey = nomineeProfile.x_handle?.replace(/^@/, "").toLowerCase();
    const paths: string[] = [`share/speaker/${slugKey}/sd.jpg`];
    if (handleKey && handleKey !== slugKey) {
      paths.push(`share/speaker/${handleKey}/sd.jpg`);
    }
    const { data: noms, error: nomError } = await service
      .from("nomination_signatures")
      .select("podcasts:podcast_id(slug)")
      .eq("nominee_profile_id", nomineeProfile.id);
    if (nomError) {
      console.error("nomination lookup error:", nomError);
    }
    type NomRow = { podcasts: { slug: string }[] | { slug: string } | null };
    const slugs: string[] = Array.from(
      new Set(
        (noms as NomRow[] ?? [])
          .flatMap((row) => {
            const p = row.podcasts;
            if (!p) return [];
            if (Array.isArray(p)) return p.map((x) => x.slug).filter(Boolean);
            return p.slug ? [p.slug] : [];
          })
          .filter((s): s is string => typeof s === "string" && s.length > 0)
      )
    );
    for (const podcastSlug of slugs) {
      for (const tone of TONES) {
        paths.push(`share/guest/${podcastSlug}/${slugKey}/${tone}.jpg`);
        if (handleKey && handleKey !== slugKey) {
          paths.push(`share/guest/${podcastSlug}/${handleKey}/${tone}.jpg`);
        }
      }
    }
    const { error: removeError } = await service.storage
      .from("seo-images")
      .remove(paths);
    if (removeError) {
      // remove() returns no error for "not found"; this only fires for permission issues.
      console.error("seo-images remove error:", removeError);
    }

    return res.status(200).json(
      successResponse({
        image_url: publicUrl,
        invalidated_count: paths.length,
      }),
    );
  } catch (err) {
    console.error("Speaker photo handler error:", err);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
