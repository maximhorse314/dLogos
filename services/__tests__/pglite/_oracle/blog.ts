// FROZEN ORACLE (2026-10-21, base c5fd003dc): the blog post page's reads before the one-statement gate and the
// slug-keyed related posts, kept only so the parity test (blogBundles.pglite.ts) proves the new reads return the
// same bytes. Never import it from app code.
import { and, asc, count, desc, eq, ilike, inArray, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { AppError } from "@/lib/errors";
import { blogCategories, blogPosts, blogPostTags, blogTags } from "@/db/schema";
import type { Db } from "@/db/client";
import type { BlogCategory, BlogPost, BlogPostCreatedBy, BlogPostStatus, BlogTag } from "@/interfaces/blog";
import type { AgentPostsQuery, BlogPostSummary } from "@/services/blog";

const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

type PostRow = typeof blogPosts.$inferSelect;

function toPost(row: PostRow): BlogPost {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    content_md: row.contentMd,
    content_html: row.contentHtml,
    cover_image_url: row.coverImageUrl,
    category_id: row.categoryId,
    status: row.status as BlogPostStatus,
    author_name: row.authorName ?? "dLogos Team",
    published_at: iso(row.publishedAt),
    meta_title: row.metaTitle,
    meta_description: row.metaDescription,
    created_by: (row.createdBy ?? "admin") as BlogPostCreatedBy,
    created_at: iso(row.createdAt) ?? row.createdAt,
    updated_at: iso(row.updatedAt) ?? row.updatedAt,
  };
}

const categoryColumns = { id: blogCategories.id, name: blogCategories.name, slug: blogCategories.slug, sort_order: blogCategories.sortOrder, created_at: blogCategories.createdAt };

/** The tags on each of these posts, by name. */
async function tagsOf(db: Db, postIds: string[]): Promise<Map<string, BlogTag[]>> {
  const out = new Map<string, BlogTag[]>();
  if (postIds.length === 0) return out;
  const rows = await db
    .select({ postId: blogPostTags.postId, id: blogTags.id, name: blogTags.name, slug: blogTags.slug, created_at: blogTags.createdAt })
    .from(blogPostTags)
    .innerJoin(blogTags, eq(blogTags.id, blogPostTags.tagId))
    .where(inArray(blogPostTags.postId, postIds))
    .orderBy(asc(blogTags.name));
  for (const { postId, ...tag } of rows) out.set(postId, [...(out.get(postId) ?? []), { ...tag, created_at: iso(tag.created_at) ?? tag.created_at }]);
  return out;
}

type CategoryRow = { id: string | null; name: string | null; slug: string | null; sort_order: number | null; created_at: string | null } | null;
const categoryOf = (c: CategoryRow): BlogCategory | null =>
  c?.id ? ({ ...c, created_at: iso(c.created_at) ?? c.created_at } as BlogCategory) : null;

/** Posts matching `where`, each with its category and tags, in `order`. */
async function readPosts(db: Db, where: SQL | undefined, page?: { limit: number; offset: number; oldest?: boolean }): Promise<BlogPost[]> {
  const base = db
    .select({ post: blogPosts, category: categoryColumns })
    .from(blogPosts)
    .leftJoin(blogCategories, eq(blogCategories.id, blogPosts.categoryId))
    .where(where);
  const rows = page
    ? await base
        .orderBy(
          page.oldest ? sql`${blogPosts.publishedAt} asc nulls last` : sql`${blogPosts.publishedAt} desc nulls last`,
          page.oldest ? asc(blogPosts.createdAt) : desc(blogPosts.createdAt),
          asc(blogPosts.id),
        )
        .limit(page.limit)
        .offset(page.offset)
    : await base.limit(1);
  const tags = await tagsOf(db, rows.map((r) => r.post.id));
  return rows.map((r) => ({ ...toPost(r.post), category: categoryOf(r.category), tags: tags.get(r.post.id) ?? [] }));
}

/** A published or draft post by slug, with its category and tags; null when there is none. */
export async function getBlogPostGate(db: Db, slug: string): Promise<BlogPost | null> {
  const [post] = await readPosts(db, and(eq(blogPosts.slug, slug), inArray(blogPosts.status, ["published", "draft"])));
  return post ?? null;
}

/** The blog agent's read: a post of any status by id, with its category and tags; `not_found` when there is none. */
export async function getPostById(db: Db, id: string): Promise<BlogPost> {
  const [post] = await readPosts(db, eq(blogPosts.id, id));
  if (!post) throw new AppError("not_found", { details: { post: id } });
  return post;
}

/** The blog agent's list: any status, filtered, a page of `per_page`, with the total. */
export async function listPostsForAgent(db: Db, q: AgentPostsQuery): Promise<{ posts: BlogPost[]; pagination: { page: number; per_page: number; total_count: number; total_pages: number } }> {
  const where = and(
    q.status === "all" ? undefined : eq(blogPosts.status, q.status),
    q.category_id ? eq(blogPosts.categoryId, q.category_id) : undefined,
    q.tag_id ? inArray(blogPosts.id, db.select({ id: blogPostTags.postId }).from(blogPostTags).where(eq(blogPostTags.tagId, q.tag_id))) : undefined,
    q.search ? ilike(blogPosts.title, `%${q.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`) : undefined,
  );
  const [[{ total }], posts] = await Promise.all([
    db.select({ total: count() }).from(blogPosts).where(where),
    readPosts(db, where, { limit: q.per_page, offset: (q.page - 1) * q.per_page, oldest: q.sort === "oldest" }),
  ]);
  const totalCount = Number(total);
  return { posts, pagination: { page: q.page, per_page: q.per_page, total_count: totalCount, total_pages: Math.ceil(totalCount / q.per_page) } };
}

const summaryColumns = {
  id: blogPosts.id,
  slug: blogPosts.slug,
  title: blogPosts.title,
  description: blogPosts.description,
  cover_image_url: blogPosts.coverImageUrl,
  author_name: blogPosts.authorName,
  published_at: blogPosts.publishedAt,
  created_at: blogPosts.createdAt,
  categoryId: blogCategories.id,
  categoryName: blogCategories.name,
  categorySlug: blogCategories.slug,
};

type SummaryRow = { [K in keyof typeof summaryColumns]: (typeof summaryColumns)[K]["_"]["data"] | null };

function toSummary(row: SummaryRow): BlogPostSummary {
  return {
    id: row.id as string,
    slug: row.slug as string,
    title: row.title as string,
    description: row.description ?? null,
    cover_image_url: row.cover_image_url ?? null,
    author_name: row.author_name ?? "dLogos Team",
    published_at: iso(row.published_at ?? null),
    created_at: iso(row.created_at ?? null) ?? "",
    category: row.categoryId ? { id: row.categoryId, name: row.categoryName ?? "", slug: row.categorySlug ?? "" } : null,
  };
}

const published = eq(blogPosts.status, "published");
const newestFirst = [sql`${blogPosts.publishedAt} desc nulls last`, desc(blogPosts.createdAt), asc(blogPosts.id)] as const;

/** Up to `limit` published posts in the post's category, newest first, filled with the newest others. */
export async function listRelatedPosts(
  db: Db,
  { postId, categoryId, limit }: { postId: string; categoryId: string | null; limit: number },
): Promise<BlogPostSummary[]> {
  const sameCategory = categoryId
    ? await db
        .select(summaryColumns)
        .from(blogPosts)
        .leftJoin(blogCategories, eq(blogCategories.id, blogPosts.categoryId))
        .where(and(published, eq(blogPosts.categoryId, categoryId), ne(blogPosts.id, postId)))
        .orderBy(...newestFirst)
        .limit(limit)
    : [];
  const rest =
    sameCategory.length < limit
      ? await db
          .select(summaryColumns)
          .from(blogPosts)
          .leftJoin(blogCategories, eq(blogCategories.id, blogPosts.categoryId))
          .where(and(published, notInArray(blogPosts.id, [postId, ...sameCategory.map((p) => p.id)])))
          .orderBy(...newestFirst)
          .limit(limit - sameCategory.length)
      : [];
  return [...sameCategory, ...rest].map(toSummary);
}

