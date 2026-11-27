import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import type { OrganizationImageSlot } from "@/interfaces/pledge";

/**
 * SETTING AN ORGANIZATION'S LOGO BY HAND, because every.org does not have one for everybody.
 *
 * The directory's pictures arrive from every.org — the import route copies the search result's
 * 24px logo, and `lib/pledging/enrichOrganization.ts` backfills the details endpoint's larger one.
 * Both of those are empty for an organization every.org hosts no artwork for (Center for Humane
 * Technology is the case that forced this route), and the beneficiary card then falls back to two
 * initials on every surface a fan sees. There was no way for an admin to supply the mark other
 * than editing the row in the Supabase dashboard.
 *
 * WHAT THIS WRITES IS CURATED, AND CURATED WINS FOREVER. `enrichOrganization` is fill-empty-only
 * by construction — a field that already holds a value is never in its patch — so once this route
 * puts a URL in `image_url`, no amount of background enrichment can replace it. The one thing that
 * still overwrites is the import route's explicit "Re-sync from every.org", which is an admin
 * asking for every.org's version out loud. Re-running this route is how you undo that.
 *
 * WE HOST THE BYTES. The upload path copies the file into our own storage bucket rather than
 * storing a link to whoever we got it from: a hotlinked mark disappears the day the other site
 * reorganizes, and it makes their server answer for our page's traffic. The `image_url` path
 * exists for URLs already on a CDN we are content to depend on, and it is the admin's call.
 *
 * The bucket is public, and `supabase.co` is in `TRUSTED_CDN_DOMAINS`, so `getProxiedImageUrl`
 * hands these URLs straight to the browser instead of routing them through `/api/v2/image-proxy`.
 *
 * TWO SLOTS, ONE ROUTE. `slot` selects which curated column the URL lands in — `"logo"` (the
 * default, so every caller written before this existed is unchanged) writes `image_url`, and
 * `"backdrop"` writes `backdrop_image_url`, the cause photograph behind the beneficiary card's
 * logo plate. It is the same gate, the same rate limit, the same magic-byte check and the same
 * bucket under a `backdrops/` prefix: a second route would be a second copy of all of that, and a
 * second bucket would be a second storage policy to keep in step. What genuinely differs is the
 * file: a backdrop is a photograph by design, so it gets a 6MB ceiling instead of 2MB, and SVG is
 * dropped from its accepted set — a vector is not a photograph, and the one thing SVG adds here is
 * a scriptable document served from our own origin behind an image the fan never asked to load.
 */

const BUCKET = "org-logos";

interface SlotConfig {
  /** The curated column this slot writes. */
  column: "image_url" | "backdrop_image_url";
  /** Prefix inside `org-logos`. Empty for logos, so existing objects keep their paths. */
  pathPrefix: string;
  maxBytes: number;
  /** MIME -> stored file extension. The key set IS the accepted set for this slot. */
  extensionByMime: Record<string, string>;
  /** Named in the refusals, so an admin is told what this slot takes. */
  acceptedLabel: string;
  sizeLabel: string;
  /** Fallback filename stem when the admin's own name sanitizes to nothing. */
  defaultStem: string;
}

const SLOTS: Record<OrganizationImageSlot, SlotConfig> = {
  logo: {
    column: "image_url",
    pathPrefix: "",
    /** ~2MB decoded. A logo is a few tens of KB; anything past this is a photograph by mistake. */
    maxBytes: 2 * 1024 * 1024,
    extensionByMime: {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
      "image/svg+xml": "svg",
    },
    acceptedLabel: "PNG, JPEG, WebP, or SVG",
    sizeLabel: "Logos must be under 2MB",
    defaultStem: "logo",
  },
  backdrop: {
    column: "backdrop_image_url",
    pathPrefix: "backdrops/",
    /** ~6MB decoded. This one IS a photograph, and a 222px-tall window wants retina pixels. */
    maxBytes: 6 * 1024 * 1024,
    extensionByMime: {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
    },
    acceptedLabel: "PNG, JPEG, or WebP",
    sizeLabel: "Backdrops must be under 6MB",
    defaultStem: "backdrop",
  },
};

const SlotSchema = z.enum(["logo", "backdrop"]);

const UploadBodySchema = z.object({
  filename: z.string().min(1, "Filename is required"),
  data: z.string().min(1, "Base64 image data is required"),
  content_type: z.string().min(1, "Content type is required"),
});

const LinkBodySchema = z.object({
  image_url: z.string().url("image_url must be an absolute http(s) URL"),
});

/**
 * Does the buffer actually START like the type it claims to be?
 *
 * The declared `content_type` decides the stored object's MIME, and a browser trusts that over the
 * bytes. Without this check an HTML error page saved from a failed download uploads happily as
 * `image/png` and renders as a broken image on the fan-facing card — which is exactly what this
 * route exists to prevent. SVG is text, so it is matched loosely on its root element.
 */
function looksLikeDeclaredImage(buffer: Buffer, mime: string): boolean {
  if (buffer.length < 12) return false;

  switch (mime) {
    case "image/png":
      return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/webp":
      return (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "image/svg+xml": {
      const head = buffer.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
      return head.startsWith("<svg") || head.startsWith("<?xml") || head.startsWith("<!doctype svg");
    }
    default:
      return false;
  }
}

/** The upload is JSON+base64 rather than multipart, matching `pages/api/v2/blog/upload.ts`. */
export const config = {
  api: {
    bodyParser: {
      // Base64 inflates by ~4/3, so the backdrop slot's 6MB file arrives as ~8MB of JSON. The limit
      // has to clear the LARGEST slot or the 6MB ceiling below is unreachable — the request would
      // die in the body parser with a 413 that says nothing about which rule refused it. The
      // per-slot `maxBytes` check is what actually enforces each ceiling.
      sizeLimit: "9mb",
    },
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requirePledgeAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!gate) return;

  const organizationId = req.query.id as string;
  if (!organizationId) {
    return res
      .status(400)
      .json(errorResponse("organization_id_required", "We could not tell which organization this is for."));
  }

  const body = (req.body ?? {}) as Record<string, unknown>;

  // Absent means "logo", so a caller written before the backdrop existed keeps working unchanged.
  // A slot we do not recognize is REFUSED rather than defaulted: silently writing a typo'd
  // `slot: "backdop"` into `image_url` would replace an organization's mark with a photograph.
  const slotResult = SlotSchema.safeParse(body.slot ?? "logo");
  if (!slotResult.success) {
    return res
      .status(400)
      .json(errorResponse("unsupported_image_slot", "Choose either \"logo\" or \"backdrop\"."));
  }
  const slot = SLOTS[slotResult.data];

  let imageUrl: string;

  // `image_url` is the BODY FIELD NAME for "a URL to store", not the column — `slot` decides where
  // it lands. Renaming it per slot would break every existing caller for no gain.
  if (typeof body.image_url === "string") {
    const link = LinkBodySchema.safeParse(body);
    if (!link.success) {
      return res
        .status(400)
        .json(errorResponse(link.error.issues.map((issue) => issue.message).join(", ")));
    }
    const parsed = new URL(link.data.image_url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return res
        .status(400)
        .json(errorResponse("image_url_not_http", "Paste an http(s) image URL."));
    }
    imageUrl = link.data.image_url;
  } else {
    const upload = UploadBodySchema.safeParse(body);
    if (!upload.success) {
      return res
        .status(400)
        .json(errorResponse(upload.error.issues.map((issue) => issue.message).join(", ")));
    }

    const { filename, data, content_type: contentType } = upload.data;
    const extension = slot.extensionByMime[contentType];
    if (!extension) {
      return res
        .status(400)
        .json(
          errorResponse(
            "unsupported_image_type",
            `${contentType} is not one we accept. Use ${slot.acceptedLabel}.`
          )
        );
    }

    const buffer = Buffer.from(data, "base64");
    if (buffer.length === 0) {
      return res.status(400).json(errorResponse("image_decode_failed", "That file did not decode."));
    }
    if (buffer.length > slot.maxBytes) {
      return res
        .status(413)
        .json(
          errorResponse(
            "image_too_large",
            `That file is ${(buffer.length / 1024 / 1024).toFixed(1)}MB. ${slot.sizeLabel}.`
          )
        );
    }
    if (!looksLikeDeclaredImage(buffer, contentType)) {
      return res
        .status(400)
        .json(
          errorResponse(
            "image_bytes_mismatch",
            `Those bytes are not ${contentType}. Re-export the file and try again.`
          )
        );
    }

    // Bucket create-if-missing, the same self-heal the speaker photo route does: the migration
    // creates it, and a database that has not caught up should not cost an admin the upload.
    const { data: existingBucket } = await gate.serviceClient.storage.getBucket(BUCKET);
    if (!existingBucket) {
      const { error: createError } = await gate.serviceClient.storage.createBucket(BUCKET, {
        public: true,
      });
      if (createError) {
        console.error("Failed to ensure org-logos bucket:", createError);
        return res
          .status(500)
          .json(errorResponse("storage_bucket_unavailable", "We could not reach image storage."));
      }
    }

    // Timestamped rather than overwritten, so a CDN holding the previous logo cannot serve it
    // after the swap. `sanitized` keeps the admin's filename recognizable in the storage browser.
    const sanitized = filename.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.[^.]*$/, "");
    const path = `${slot.pathPrefix}${organizationId}/${Date.now()}-${sanitized || slot.defaultStem}.${extension}`;

    const { error: uploadError } = await gate.serviceClient.storage
      .from(BUCKET)
      .upload(path, buffer, { contentType, upsert: true });
    if (uploadError) {
      console.error(`Failed to upload organization ${slotResult.data}:`, uploadError);
      return res
        .status(500)
        .json(errorResponse("image_upload_failed", "We could not store that image."));
    }

    imageUrl = gate.serviceClient.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }

  try {
    const { data, error } = await gate.serviceClient
      .from("verified_organizations")
      .update({ [slot.column]: imageUrl, updated_at: new Date().toISOString() })
      .eq("id", organizationId)
      .select("*")
      .single();

    if (error) {
      throw error;
    }
    if (!data) {
      return res
        .status(404)
        .json(errorResponse("organization_not_found", "That organization is not in the directory."));
    }

    return res.status(200).json(successResponse(data));
  } catch (error) {
    console.error("Failed to set organization image:", error);
    return res
      .status(500)
      .json(errorResponse("organization_image_write_failed", "We could not save that image."));
  }
}
