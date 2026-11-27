import slugify from "slugify";
import { and, eq, like, ne, or } from "drizzle-orm";
import { blogPosts, blogPostTags } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { validateBlogHtml } from "@/lib/blog/htmlAllowlist";
import { renderBlogMarkdown } from "@/utils/blogRenderer";
import { stripTitleEmphasis } from "@/utils/blogTitle";
import type { BlogPost } from "@/interfaces/blog";
import { getPostById } from "./reads";

/**
 * THE BLOG AGENT'S WRITES (`POST /api/v2/blog/posts`, `PUT|DELETE /api/v2/blog/posts/[id]`): a
 * new post (a unique slug from its title), an edit (slug renames refused on a collision; the first
 * publish stamps `published_at`), a delete. Every body that reaches the table passes the editorial
 * HTML allow-list (`blog_html_disallowed` with the issues); markdown is rendered to HTML first.
 */

export interface NewBlogPost {
  title: string;
  content_md?: string | null;
  content_html?: string | null;
  description?: string | null;
  cover_image_url?: string | null;
  category_id?: string | null;
  tag_ids?: string[];
  status: "draft" | "published";
  author_name?: string;
  meta_title?: string | null;
  meta_description?: string | null;
  created_by: "admin" | "agent";
}

export type BlogPostChanges = Partial<Omit<NewBlogPost, "status" | "created_by">> & {
  slug?: string;
  status?: "draft" | "published";
  created_by?: "admin" | "agent";
};

/** The HTML a body source yields (HTML wins, else rendered markdown), checked against the allow-list; null when neither has text. */
async function checkedHtml(html: string | null | undefined, md: string | null | undefined): Promise<string | null> {
  const body = html?.trim() ? html : md?.trim() ? await renderBlogMarkdown(md) : null;
  if (body === null) return null;
  const check = validateBlogHtml(body);
  if (!check.ok) throw new AppError("blog_html_disallowed", { details: { issues: check.issues.map((i) => i.message) } });
  return body;
}

/** `base`, else `base-2`, `base-3`, ... : the first slug no post has (one read of the candidates). */
async function uniqueSlug(db: Db, title: string): Promise<string> {
  const base = slugify(stripTitleEmphasis(title), { lower: true, strict: true }) || "post";
  const taken = new Set(
    (await db.select({ slug: blogPosts.slug }).from(blogPosts).where(or(eq(blogPosts.slug, base), like(blogPosts.slug, `${base}-%`)))).map((r) => r.slug),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; n <= 100; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${Date.now()}`;
}

export async function createPost(db: Db, input: NewBlogPost): Promise<BlogPost> {
  const contentHtml = await checkedHtml(input.content_html, input.content_md);
  if (contentHtml === null) throw new AppError("invalid_input", { details: { content_md: "Either content_md or content_html is required." } });
  const slug = await uniqueSlug(db, input.title);
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(blogPosts)
      .values({
        slug,
        title: input.title,
        contentMd: input.content_md ?? null,
        contentHtml,
        description: input.description || null,
        coverImageUrl: input.cover_image_url || null,
        categoryId: input.category_id || null,
        status: input.status,
        authorName: input.author_name || "dLogos Team",
        publishedAt: input.status === "published" ? new Date().toISOString() : null,
        metaTitle: input.meta_title || null,
        metaDescription: input.meta_description || null,
        createdBy: input.created_by,
      })
      .returning({ id: blogPosts.id });
    if (input.tag_ids?.length) await tx.insert(blogPostTags).values(input.tag_ids.map((tagId) => ({ postId: row.id, tagId })));
    return row.id;
  });
  return getPostById(db, id);
}

export async function updatePost(db: Db, input: { id: string; changes: BlogPostChanges }): Promise<BlogPost> {
  const { id, changes } = input;
  const [existing] = await db.select({ slug: blogPosts.slug, publishedAt: blogPosts.publishedAt }).from(blogPosts).where(eq(blogPosts.id, id)).limit(1);
  if (!existing) throw new AppError("not_found", { details: { post: id } });

  const set: Partial<typeof blogPosts.$inferInsert> = {};
  if (changes.slug !== undefined && changes.slug !== existing.slug) {
    const [collision] = await db.select({ id: blogPosts.id }).from(blogPosts).where(and(eq(blogPosts.slug, changes.slug), ne(blogPosts.id, id))).limit(1);
    if (collision) throw new AppError("conflict", { details: { slug: changes.slug } });
    set.slug = changes.slug;
  }
  if (changes.title !== undefined) set.title = changes.title;
  if (changes.description !== undefined) set.description = changes.description;
  if (changes.cover_image_url !== undefined) set.coverImageUrl = changes.cover_image_url;
  if (changes.category_id !== undefined) set.categoryId = changes.category_id;
  if (changes.author_name !== undefined) set.authorName = changes.author_name;
  if (changes.meta_title !== undefined) set.metaTitle = changes.meta_title;
  if (changes.meta_description !== undefined) set.metaDescription = changes.meta_description;
  if (changes.created_by !== undefined) set.createdBy = changes.created_by;
  if (changes.content_html !== undefined || changes.content_md !== undefined) {
    const html = await checkedHtml(changes.content_html, changes.content_md);
    if (changes.content_md !== undefined) set.contentMd = changes.content_md;
    if (changes.content_html !== undefined) set.contentHtml = changes.content_html;
    // Markdown only: the rendered HTML is stored too.
    if (html !== null && changes.content_html === undefined) set.contentHtml = html;
  }
  if (changes.status !== undefined) {
    set.status = changes.status;
    if (changes.status === "published" && !existing.publishedAt) set.publishedAt = new Date().toISOString();
  }
  if (Object.keys(set).length === 0 && changes.tag_ids === undefined) throw new AppError("invalid_input", { details: { body: "No fields to update" } });

  await db.transaction(async (tx) => {
    if (Object.keys(set).length > 0) await tx.update(blogPosts).set(set).where(eq(blogPosts.id, id));
    if (changes.tag_ids !== undefined) {
      await tx.delete(blogPostTags).where(eq(blogPostTags.postId, id));
      if (changes.tag_ids.length) await tx.insert(blogPostTags).values(changes.tag_ids.map((tagId) => ({ postId: id, tagId })));
    }
  });
  return getPostById(db, id);
}

/** Deletes a post (its tag links cascade); `not_found` when there is none. */
export async function deletePost(db: Db, input: { id: string }): Promise<{ deleted: true }> {
  const removed = await db.delete(blogPosts).where(eq(blogPosts.id, input.id)).returning({ id: blogPosts.id });
  if (removed.length === 0) throw new AppError("not_found", { details: { post: input.id } });
  return { deleted: true };
}
