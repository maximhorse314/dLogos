import { z } from "zod";
import { BlogPostsQuerySchema, CreateBlogPostSchema } from "@/schemas/blog";
import { BLOG_AGENT, htmlIssues } from "@/lib/blog/agentGuard";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { createPost, listPostsForAgent } from "@/services/blog";

/**
 * GET / POST /api/v2/blog/posts: the blog agent's list (any status) and create. Kept for that
 * outside caller (`.claude/skills/create-dlogos-blog`), behind its API key (`lib/blog/agentGuard.ts`).
 * The site's blog reads `services/blog` directly.
 */

const LIST = { ...BLOG_AGENT, schema: BlogPostsQuerySchema, methods: ["GET", "POST"], limit: { key: "/api/v2/blog/posts", max: 30 } };
const CREATE = { ...BLOG_AGENT, schema: CreateBlogPostSchema, methods: ["GET", "POST"], limit: { key: "/api/v2/blog/posts:write", max: 20 } };

export const OPTIONS = (request: Request) => preflight(request, LIST);

export async function GET(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, LIST);
    return toResponse(ok(await callService(listPostsForAgent, input)), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, LIST) });
  }
}

export async function POST(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CREATE);
    const body: z.infer<typeof CreateBlogPostSchema> = input;
    const reply = await callService(createPost, body, (r) => {
      if (r.ok) return { data: { post: r.data }, message: "Draft created." };
      return { message: r.error.code === "blog_html_disallowed" ? htmlIssues(r.error.details) : undefined };
    });
    return toResponse(ok(reply), { status: 201, headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CREATE) });
  }
}
