import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { z } from "zod";

/**
 * Media upload for blog posts and campaign assets.
 *
 * Three ways in. Two of them proxy the bytes THROUGH this Vercel function, and
 * therefore cannot exceed Vercel's 4.5MB request-body limit (413
 * FUNCTION_PAYLOAD_TOO_LARGE is thrown by the platform before this handler runs):
 *
 *   1. JSON    - POST {filename, data (base64), content_type}. The original shape;
 *                the blog editor and existing automations use it. Base64 inflates
 *                by 4/3, so this path dies just past ~3.4MB of file — Vercel's
 *                4.5MB limit, not ours.
 *   2. RAW     - POST the bytes as the body with the file's own Content-Type and
 *                an `x-upload-filename` header (or `?filename=`). No base64 step,
 *                but still capped at Vercel's 4.5MB.
 *   3. PRESIGN - POST {filename, content_type, presign: true}. No file bytes in
 *                the request at all. The handler mints a Supabase signed upload
 *                URL (2h TTL) and the client PUTs the bytes straight to Supabase
 *                Storage, bypassing Vercel entirely. This is the ONLY path that
 *                reaches the 50MB cap.
 *
 * Video is accepted because this endpoint doubles as the media host for campaign
 * content authored elsewhere (Airtable takes a URL, not a binary).
 */
const ALLOWED_CONTENT_TYPE = /^(image|video)\/[a-z0-9][a-z0-9.+_-]*$/i;

/**
 * Cap on the DECODED file. Enforced while reading the stream, so an oversized
 * upload is refused with the standard envelope before anything is buffered.
 *
 * Deliberately equal to the Supabase project-wide storage upload limit, measured
 * at 52428800 on BOTH staging and production (2026-08-28). That limit is a
 * per-project dashboard setting (Storage -> Settings), NOT anything in this repo,
 * so raising this constant alone just moves the rejection to storage, where it
 * reads as a server fault. Keep the two in step.
 */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/** Base64 is 4/3 the size of what it encodes; the rest is the JSON envelope. */
const MAX_JSON_BODY_BYTES = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 64 * 1024;

export const config = {
  api: {
    // We read the stream ourselves: the raw path is binary, and the byte cap has
    // to be enforced as bytes arrive rather than after a body is fully buffered.
    bodyParser: false,
  },
};

const JsonUploadSchema = z.object({
  filename: z.string().min(1, "Filename is required"),
  data: z.string().min(1, "Base64 data is required"),
  content_type: z
    .string()
    .regex(ALLOWED_CONTENT_TYPE, "Must be an image or video content type"),
});

/**
 * Presign mode: the request carries NO file bytes. It mints a signed upload URL
 * and the client PUTs the bytes straight to Supabase Storage, bypassing Vercel's
 * 4.5MB body limit — the only way to reach the 50MB cap.
 */
const PresignSchema = z.object({
  filename: z.string().min(1, "Filename is required"),
  content_type: z
    .string()
    .regex(ALLOWED_CONTENT_TYPE, "Must be an image or video content type"),
  presign: z.literal(true),
});

interface PresignResponse {
  /** The signed URL to PUT the raw file bytes to (2h TTL). */
  uploadUrl: string;
  /** The storage path the file will land at. */
  path: string;
  /** The public URL to use once the PUT completes. */
  publicUrl: string;
}

function formatMb(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))}MB`;
}

type ReadResult =
  | { ok: true; body: Buffer }
  | { ok: false; reason: "too_large"; limit: number };

/** Buffers the request, bailing out the moment it passes `maxBytes`. */
async function readBody(req: NextApiRequest, maxBytes: number): Promise<ReadResult> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > maxBytes) {
      req.destroy();
      return { ok: false, reason: "too_large", limit: maxBytes };
    }
    chunks.push(buf);
  }

  return { ok: true, body: Buffer.concat(chunks) };
}

function headerValue(req: NextApiRequest, name: string): string {
  const raw = req.headers[name];
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ url: string } | PresignResponse>>
) {
  const { method } = req;

  if (method !== "POST") {
    return res
      .status(405)
      .json(errorResponse(`Method ${method} Not Allowed`, "That request method is not supported."));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  try {
    const requestContentType = headerValue(req, "content-type").split(";")[0].trim().toLowerCase();
    const isJsonUpload = requestContentType === "application/json";

    const read = await readBody(req, isJsonUpload ? MAX_JSON_BODY_BYTES : MAX_UPLOAD_BYTES);
    if (!read.ok) {
      return res
        .status(413)
        .json(
          errorResponse(
            `file_too_large: request exceeded ${read.limit} bytes`,
            `That file is over the ${formatMb(MAX_UPLOAD_BYTES)} limit. Please compress it or upload a shorter clip.`
          )
        );
    }

    let filename: string;
    let contentType: string;
    let buffer: Buffer;

    if (isJsonUpload) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(read.body.toString("utf8"));
      } catch {
        return res
          .status(400)
          .json(errorResponse("invalid_json", "That request body wasn't valid JSON."));
      }

      // Presign mode: no file bytes in the request. Mint a signed upload URL and
      // return it — the client PUTs the bytes directly to Supabase, bypassing
      // Vercel's 4.5MB body cap. This is the only path that reaches 50MB.
      const isPresign =
        typeof parsed === "object" &&
        parsed !== null &&
        (parsed as Record<string, unknown>).presign === true;

      if (isPresign) {
        const validation = PresignSchema.safeParse(parsed);
        if (!validation.success) {
          const detail = validation.error.issues.map((i) => i.message).join(", ");
          return res
            .status(400)
            .json(errorResponse(`invalid_body: ${detail}`, `Couldn't prepare that upload: ${detail}`));
        }

        const supabase = createBackendServiceRoleClient();
        const timestamp = Date.now();
        const sanitizedFilename = validation.data.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `blog/${timestamp}/${sanitizedFilename}`;

        const { data: signData, error: signError } = await supabase.storage
          .from("blog-images")
          .createSignedUploadUrl(path, { upsert: true });

        if (signError || !signData) {
          console.error("Error signing blog upload:", signError);
          return res
            .status(500)
            .json(errorResponse("presign_failed", "Couldn't prepare that upload right now. Please try again."));
        }

        const { data: urlData } = supabase.storage.from("blog-images").getPublicUrl(path);

        return res.status(200).json(
          successResponse(
            { uploadUrl: signData.signedUrl, path, publicUrl: urlData.publicUrl },
            "PUT the file bytes to `uploadUrl`, then use `publicUrl`."
          )
        );
      }

      const validation = JsonUploadSchema.safeParse(parsed);
      if (!validation.success) {
        const detail = validation.error.issues.map((i) => i.message).join(", ");
        return res
          .status(400)
          .json(errorResponse(`invalid_body: ${detail}`, `Couldn't upload that file: ${detail}`));
      }

      filename = validation.data.filename;
      contentType = validation.data.content_type;
      buffer = Buffer.from(validation.data.data, "base64");
    } else {
      // Raw path: the body IS the file, so its type and name come from the request.
      const rawFilename =
        headerValue(req, "x-upload-filename") ||
        (typeof req.query.filename === "string" ? req.query.filename : "");

      if (!rawFilename) {
        return res
          .status(400)
          .json(
            errorResponse(
              "missing_filename",
              "A raw upload needs the file's name in an x-upload-filename header or a ?filename= query parameter."
            )
          );
      }

      if (!ALLOWED_CONTENT_TYPE.test(requestContentType)) {
        return res
          .status(400)
          .json(
            errorResponse(
              `invalid_content_type: ${requestContentType || "(none)"}`,
              "Couldn't upload that file: the Content-Type must be an image or video type."
            )
          );
      }

      filename = rawFilename;
      contentType = requestContentType;
      buffer = read.body;
    }

    if (buffer.length === 0) {
      return res
        .status(400)
        .json(errorResponse("empty_file", "That file came through empty. Please try again."));
    }

    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res
        .status(413)
        .json(
          errorResponse(
            `file_too_large: ${buffer.length} bytes`,
            `That file is ${formatMb(buffer.length)}. The limit is ${formatMb(MAX_UPLOAD_BYTES)}. Please compress it or upload a shorter clip.`
          )
        );
    }

    const supabase = createBackendServiceRoleClient();

    // Generate upload path: blog/{timestamp}/{filename}
    const timestamp = Date.now();
    const sanitizedFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `blog/${timestamp}/${sanitizedFilename}`;

    const { error: uploadError } = await supabase.storage
      .from("blog-images")
      .upload(path, buffer, {
        contentType,
        upsert: true,
      });

    if (uploadError) {
      // Full detail stays server-side; the response carries a stable code only.
      console.error("Error uploading media to blog-images:", {
        path,
        contentType,
        bytes: buffer.length,
        error: uploadError.message,
      });

      const isTooLarge = /exceeded|too large|maximum size/i.test(uploadError.message);
      return res
        .status(isTooLarge ? 413 : 500)
        .json(
          errorResponse(
            isTooLarge ? "storage_file_too_large" : "storage_upload_failed",
            isTooLarge
              ? "Storage rejected that file for being too large. Please upload a smaller file."
              : "Couldn't upload that file right now. Please try again."
          )
        );
    }

    const { data: urlData } = supabase.storage.from("blog-images").getPublicUrl(path);

    return res
      .status(201)
      .json(successResponse({ url: urlData.publicUrl }, "File uploaded."));
  } catch (error) {
    console.error("Error in blog upload handler:", error);
    return res
      .status(500)
      .json(
        errorResponse("internal_error", "Couldn't upload that file right now. Please try again.")
      );
  }
}
