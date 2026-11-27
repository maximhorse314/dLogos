import { z } from "zod";
import { UpdateBlogPostSchema } from "@/schemas/blog";
import { BLOG_AGENT, htmlIssues } from "@/lib/blog/agentGuard";
import { guardRequest, ok, preflight, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { deletePost, getPostById, updatePost } from "@/services/blog";

/**
 * GET / PUT / DELETE /api/v2/blog/posts/[id]: the blog agent's read, edit (rename the slug,
 * publish) and delete, behind its API key (`lib/blog/agentGuard.ts`).
 */

type Ctx = { params: Promise<{ id: string }> };
const Id = z.object({ id: z.string().uuid("Invalid post ID") });
const METHODS = ["GET", "PUT", "DELETE"];
const READ = { ...BLOG_AGENT, schema: Id, methods: METHODS, limit: { key: "/api/v2/blog/posts/[id]", max: 60 } };
const EDIT = { ...BLOG_AGENT, schema: Id.extend({ changes: UpdateBlogPostSchema }), methods: METHODS, limit: { key: "/api/v2/blog/posts:write", max: 20 } };

export const OPTIONS = (request: Request) => preflight(request, READ);

export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    const { input, headers } = await guardRequest(request, { ...READ, raw: { id } });
    return toResponse(ok(await callService(getPostById, input.id, (r) => (r.ok ? { data: { post: r.data } } : {}))), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, READ) });
  }
}

export async function PUT(request: Request, { params }: Ctx) {
  const { id } = await params;
  const changes = await request.json().catch(() => null);
  try {
    const { input, headers } = await guardRequest(request, { ...EDIT, raw: { id, changes } });
    const reply = await callService(updatePost, input, (r) => {
      if (r.ok) return { data: { post: r.data }, message: "Post updated." };
      if (r.error.code === "conflict") return { message: `Slug "${input.changes.slug}" is already in use by another post.` };
      return { message: r.error.code === "blog_html_disallowed" ? htmlIssues(r.error.details) : undefined };
    });
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, EDIT) });
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    const { input, headers } = await guardRequest(request, { ...READ, raw: { id }, limit: EDIT.limit });
    return toResponse(ok(await callService(deletePost, input, (r) => (r.ok ? { message: "Post deleted." } : {}))), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, READ) });
  }
}
