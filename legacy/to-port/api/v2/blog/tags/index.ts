import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { CreateBlogTagSchema } from "@/schemas/blog";
import { BlogTag } from "@/interfaces/blog";
import { withPublicReadApi } from "@/utils/apiSecurity";
import slugify from "slugify";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ tags: BlogTag[] } | { tag: BlogTag } | null>>
) {
  const { method } = req;

  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleGetTags(req, res);
  }

  if (method === "POST") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleCreateTag(req, res);
  }

  if (method === "DELETE") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleDeleteTag(req, res);
  }

  return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
}

/**
 * GET /api/v2/blog/tags - List all tags sorted by name
 */
async function handleGetTags(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ tags: BlogTag[] }>>
) {
  try {
    const supabase = createBackendServiceRoleClient();

    const { data: tags, error } = await supabase
      .from("blog_tags")
      .select("*")
      .order("name", { ascending: true });

    if (error) {
      console.error("Error fetching blog tags:", error);
      return res.status(500).json(errorResponse("fetch_tags_failed", "Failed to fetch tags. Please try again."));
    }

    return res.status(200).json(successResponse({ tags: tags || [] }));
  } catch (error) {
    console.error("Error in handleGetTags:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * POST /api/v2/blog/tags - Create a new tag
 */
async function handleCreateTag(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ tag: BlogTag }>>
) {
  try {
    const validation = CreateBlogTagSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json(
        errorResponse(`Invalid request body: ${validation.error.issues.map(i => i.message).join(", ")}`)
      );
    }

    const { name } = validation.data;
    const supabase = createBackendServiceRoleClient();

    const slug = slugify(name, { lower: true, strict: true });

    // Check for slug collision
    const { data: existing } = await supabase
      .from("blog_tags")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

    if (existing) {
      return res.status(409).json(errorResponse(`A tag with slug "${slug}" already exists`));
    }

    const { data: tag, error: createError } = await supabase
      .from("blog_tags")
      .insert({ name, slug })
      .select("*")
      .single();

    if (createError) {
      console.error("Error creating blog tag:", createError);
      return res.status(500).json(errorResponse("create_tag_failed", "Failed to create tag. Please try again."));
    }

    return res.status(201).json(successResponse({ tag }));
  } catch (error) {
    console.error("Error in handleCreateTag:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * DELETE /api/v2/blog/tags?id=<uuid> - Delete a tag
 */
async function handleDeleteTag(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<null>>
) {
  try {
    const { id } = req.query;
    if (!id || typeof id !== "string") {
      return res.status(400).json(errorResponse("Missing required query parameter: id"));
    }

    const supabase = createBackendServiceRoleClient();

    const { error } = await supabase
      .from("blog_tags")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Error deleting blog tag:", error);
      return res.status(500).json(errorResponse("delete_tag_failed", "Failed to delete tag. Please try again."));
    }

    return res.status(200).json(successResponse(null));
  } catch (error) {
    console.error("Error in handleDeleteTag:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
