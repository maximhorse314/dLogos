import { z } from "zod";

export const CreateBlogPostSchema = z
  .object({
    title: z.string().min(1, "Title is required").max(200, "Title cannot exceed 200 characters"),
    // Either content_md (legacy markdown path) OR content_html (editorial HTML
    // path with strict allowlist) must be provided. Editor and seed scripts
    // can submit either.
    content_md: z.string().optional().nullable(),
    content_html: z.string().optional().nullable(),
    description: z.string().max(500).optional().nullable(),
    cover_image_url: z.string().url().optional().nullable(),
    category_id: z.string().uuid().optional().nullable(),
    tag_ids: z.array(z.string().uuid()).optional(),
    status: z.enum(["draft", "published"]).default("draft"),
    author_name: z.string().max(100).optional(),
    meta_title: z.string().max(100).optional().nullable(),
    meta_description: z.string().max(300).optional().nullable(),
    created_by: z.enum(["admin", "agent"]).default("admin"),
  })
  .refine(
    (data) =>
      (data.content_md && data.content_md.trim().length > 0) ||
      (data.content_html && data.content_html.trim().length > 0),
    { message: "Either content_md or content_html is required.", path: ["content_md"] },
  );

// Lowercase kebab-case slug: a-z 0-9 with single hyphens between segments.
// Exported so the admin editor validates slugs against the exact same rule
// the API enforces (single canonical source of truth).
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const UpdateBlogPostSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  // Optional slug rename. Validated against SLUG_REGEX so callers can't
  // smuggle non-URL-safe characters; uniqueness is enforced in the PUT
  // handler against other blog_posts rows.
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(SLUG_REGEX, "Slug must be lowercase kebab-case (a–z, 0–9, hyphens between segments).")
    .optional(),
  content_md: z.string().optional().nullable(),
  content_html: z.string().optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  cover_image_url: z.string().url().optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  tag_ids: z.array(z.string().uuid()).optional(),
  status: z.enum(["draft", "published"]).optional(),
  author_name: z.string().max(100).optional(),
  meta_title: z.string().max(100).optional().nullable(),
  meta_description: z.string().max(300).optional().nullable(),
  created_by: z.enum(["admin", "agent"]).optional(),
});

export const BlogPostsQuerySchema = z.object({
  status: z.enum(["draft", "published", "archived", "all"]).default("published"),
  category_id: z.string().uuid().optional(),
  tag_id: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  per_page: z.coerce.number().int().positive().max(50).default(10),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  search: z.string().optional(),
});

export const CreateBlogCategorySchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  sort_order: z.coerce.number().int().optional(),
});

export const CreateBlogTagSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
});
