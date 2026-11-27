import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { CreateBlogCategorySchema } from "@/schemas/blog";
import { BlogCategory } from "@/interfaces/blog";
import { withPublicReadApi } from "@/utils/apiSecurity";
import slugify from "slugify";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ categories: BlogCategory[] } | { category: BlogCategory } | null>>
) {
  const { method } = req;

  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleGetCategories(req, res);
  }

  if (method === "POST") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleCreateCategory(req, res);
  }

  if (method === "DELETE") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["DELETE", "OPTIONS"],
      rateLimit: { maxRequests: 20, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

    return handleDeleteCategory(req, res);
  }

  return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
}

/**
 * GET /api/v2/blog/categories - List all categories sorted by sort_order
 */
async function handleGetCategories(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ categories: BlogCategory[] }>>
) {
  try {
    const supabase = createBackendServiceRoleClient();

    const { data: categories, error } = await supabase
      .from("blog_categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      console.error("Error fetching blog categories:", error);
      return res.status(500).json(errorResponse("fetch_categories_failed", "Failed to fetch categories. Please try again."));
    }

    return res.status(200).json(successResponse({ categories: categories || [] }));
  } catch (error) {
    console.error("Error in handleGetCategories:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * POST /api/v2/blog/categories - Create a new category
 */
async function handleCreateCategory(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ category: BlogCategory }>>
) {
  try {
    const validation = CreateBlogCategorySchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json(
        errorResponse(`Invalid request body: ${validation.error.issues.map(i => i.message).join(", ")}`)
      );
    }

    const { name, sort_order } = validation.data;
    const supabase = createBackendServiceRoleClient();

    const slug = slugify(name, { lower: true, strict: true });

    // Check for slug collision
    const { data: existing } = await supabase
      .from("blog_categories")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

    if (existing) {
      return res.status(409).json(errorResponse(`A category with slug "${slug}" already exists`));
    }

    const { data: category, error: createError } = await supabase
      .from("blog_categories")
      .insert({
        name,
        slug,
        sort_order: sort_order ?? 0,
      })
      .select("*")
      .single();

    if (createError) {
      console.error("Error creating blog category:", createError);
      return res.status(500).json(errorResponse("create_category_failed", "Failed to create category. Please try again."));
    }

    return res.status(201).json(successResponse({ category }));
  } catch (error) {
    console.error("Error in handleCreateCategory:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}

/**
 * DELETE /api/v2/blog/categories?id=<uuid> - Delete a category
 */
async function handleDeleteCategory(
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
      .from("blog_categories")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Error deleting blog category:", error);
      return res.status(500).json(errorResponse("delete_category_failed", "Failed to delete category. Please try again."));
    }

    return res.status(200).json(successResponse(null));
  } catch (error) {
    console.error("Error in handleDeleteCategory:", error);
    return res.status(500).json(
      errorResponse("internal_error", "Something went wrong. Please try again.")
    );
  }
}
