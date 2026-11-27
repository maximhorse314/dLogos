// DEPRECATED (architecture revision, 2026-10-16): retired; the blog agent never called it and the blog page reads services/blog getBlogPostGate. Unserved. See docs/features/api/route-ledger.md.
import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { getDb } from "@/db/client";
import { unwrapServiceResult } from "@/lib/api/serviceResult";
import { getBlogPostGate } from "@/services/blog";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { BlogPost } from "@/interfaces/blog";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { z } from "zod";

const SlugSchema = z.object({
  slug: z.string().min(1, "Slug is required"),
});

/** The blog page's post gate (`services/blog`). Throws on a failed read. */
async function readPostGate(slug: string): Promise<BlogPost | null> {
  return unwrapServiceResult(await getBlogPostGate(await getDb(), slug), "[blog] post");
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ post: BlogPost }>>
) {
  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Validate slug
  const slugValidation = SlugSchema.safeParse(req.query);
  if (!slugValidation.success) {
    return res.status(400).json(
      errorResponse(`Invalid slug: ${slugValidation.error.issues.map(i => i.message).join(", ")}`)
    );
  }

  const { slug } = slugValidation.data;

  try {
    const post = await readPostGate(slug);

    // The gate also returns drafts (the blog page previews them by link); this public read never does.
    if (post?.status !== "published") {
      return res.status(404).json(errorResponse("Post not found"));
    }

    return res.status(200).json(successResponse({ post }));
  } catch (error) {
    console.error("Error in handleGetPostBySlug:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
