import { and, asc, count, desc, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { jsonObject, type IdRef } from "@/db/bundle";
import { blogCategories, blogPosts, blogPostTags, blogTags } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import type { BlogCategory, BlogPost, BlogPostCreatedBy, BlogPostStatus, BlogTag } from "@/interfaces/blog";

/**
 * THE BLOG'S READS, on Drizzle: the post gate (a post by slug with its category and tags, drafts
 * included so they preview by link), a post's related posts and one page of the index (`/blog`,
 * `/blog/[slug]`); the sitemap's entries; and the blog agent's reads (any status, by id or a page).
 * Failed reads throw raw (`callService` reports them).
 */

/** 1 featured + 6 grid on page 1. */
export const BLOG_POSTS_PER_PAGE = 7;

/** The fields a post card renders: the index never reads a post body. */
export type BlogPostSummary = Pick<
  BlogPost,
  "id" | "slug" | "title" | "description" | "cover_image_url" | "author_name" | "published_at" | "created_at"
> & { category: Pick<BlogCategory, "id" | "name" | "slug"> | null };

export interface BlogIndexData {
  posts: BlogPostSummary[];
  categories: BlogCategory[];
  totalCount: number;
  currentPage: number;
  activeCategory: string | null;
  activeTag: string | null;
}

export interface BlogIndexQuery {
  categorySlug: string | null;
  tagSlug: string | null;
  page: number;
}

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

/** Each post's tags, by name, as one JSON column of the post's own row (correlated on `blog_posts.id`). */
const tagsColumn = sql<RawTag[]>`(select coalesce(json_agg(${jsonObject({ id: blogTags.id, name: blogTags.name, slug: blogTags.slug, created_at: blogTags.createdAt })} order by ${blogTags.name}), '[]'::json) from ${blogPostTags} inner join ${blogTags} on ${blogTags.id} = ${blogPostTags.tagId} where ${blogPostTags.postId} = ${blogPosts.id})`;

type RawTag = { id: string; name: string; slug: string; created_at: string };
const toTag = (tag: RawTag): BlogTag => ({ ...tag, created_at: iso(tag.created_at) ?? tag.created_at });

type CategoryRow = { id: string | null; name: string | null; slug: string | null; sort_order: number | null; created_at: string | null } | null;
const categoryOf = (c: CategoryRow): BlogCategory | null =>
  c?.id ? ({ ...c, created_at: iso(c.created_at) ?? c.created_at } as BlogCategory) : null;

/** Posts matching `where`, each with its category and tags, in `order`: one statement. */
async function readPosts(db: Db, where: SQL | undefined, page?: { limit: number; offset: number; oldest?: boolean }): Promise<BlogPost[]> {
  const base = db
    .select({ post: blogPosts, category: categoryColumns, tags: tagsColumn })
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
  return rows.map((r) => ({ ...toPost(r.post), category: categoryOf(r.category), tags: (r.tags ?? []).map(toTag) }));
}

/** The post a page's slug names, as the gate finds it (published or a draft): the key of the page's other reads. */
const gateVisible = inArray(blogPosts.status, ["published", "draft"]);

/** A published or draft post by slug, with its category and tags; null when there is none. */
export async function getBlogPostGate(db: Db, slug: string): Promise<BlogPost | null> {
  const [post] = await readPosts(db, and(eq(blogPosts.slug, slug), gateVisible));
  return post ?? null;
}

/** The blog agent's read: a post of any status by id, with its category and tags; `not_found` when there is none. */
export async function getPostById(db: Db, id: string): Promise<BlogPost> {
  const [post] = await readPosts(db, eq(blogPosts.id, id));
  if (!post) throw new AppError("not_found", { details: { post: id } });
  return post;
}

export interface AgentPostsQuery {
  status: "draft" | "published" | "archived" | "all";
  category_id?: string;
  tag_id?: string;
  page: number;
  per_page: number;
  sort: "newest" | "oldest";
  search?: string;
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

/** The sitemap's entries: every published post's slug and dates, newest first (capped at 5000). */
export async function listSitemapPosts(db: Db): Promise<Array<{ slug: string; updatedAt: string | null; publishedAt: string | null }>> {
  return db
    .select({ slug: blogPosts.slug, updatedAt: blogPosts.updatedAt, publishedAt: blogPosts.publishedAt })
    .from(blogPosts)
    .where(eq(blogPosts.status, "published"))
    .orderBy(sql`${blogPosts.publishedAt} desc nulls last`)
    .limit(5000);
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

/**
 * The builder of a post's related posts: up to `limit` published posts in its category, newest first,
 * filled with the newest others, never the post itself; one statement. `postId` and `categoryId` are
 * values or expressions the statement resolves itself (`IdRef`: the page's slug, `relatedBySlug`).
 */
export function relatedPostsQuery(db: Db, { postId, categoryId, limit }: { postId: IdRef; categoryId: IdRef | null; limit: number }) {
  // Same category first (a post without one has none to put first), then the newest.
  const order = categoryId === null ? newestFirst : [sql`coalesce(${blogPosts.categoryId} = ${categoryId}, false) desc`, ...newestFirst];
  return db
    .select(summaryColumns)
    .from(blogPosts)
    .leftJoin(blogCategories, eq(blogCategories.id, blogPosts.categoryId))
    .where(and(published, sql`${blogPosts.id} <> ${postId}`))
    .orderBy(...order)
    .limit(limit);
}

/** Up to `limit` published posts in the post's category, newest first, filled with the newest others. */
export async function listRelatedPosts(
  db: Db,
  { postId, categoryId, limit }: { postId: string; categoryId: string | null; limit: number },
): Promise<BlogPostSummary[]> {
  return (await relatedPostsQuery(db, { postId, categoryId, limit })).map(toSummary);
}

/**
 * The related posts of the post a page's slug names (as the gate finds it), resolved inside the one
 * statement, so the page reads them beside the gate instead of after it. None for an unknown slug.
 */
export async function listRelatedPostsBySlug(db: Db, { slug, limit }: { slug: string; limit: number }): Promise<BlogPostSummary[]> {
  const self = alias(blogPosts, "this_post");
  const of = (column: typeof self.id | typeof self.categoryId) =>
    sql`(select ${column} from ${blogPosts} ${sql.identifier("this_post")} where ${and(eq(self.slug, slug), inArray(self.status, ["published", "draft"]))} limit 1)`;
  return (await relatedPostsQuery(db, { postId: of(self.id), categoryId: of(self.categoryId), limit })).map(toSummary);
}

/**
 * One page of published posts, newest first, filtered by category slug and/or tag slug, with the
 * category pills: an unknown category or tag slug is ignored (all posts), a known tag no post
 * carries is an empty page. The total is counted before the page is sliced.
 */
export async function listBlogPosts(db: Db, query: BlogIndexQuery): Promise<BlogIndexData> {
  const page = Math.max(1, Math.floor(query.page) || 1);
  const [categories, category, tag] = await Promise.all([
    db.select(categoryColumns).from(blogCategories).orderBy(asc(blogCategories.sortOrder), asc(blogCategories.name)),
    query.categorySlug ? db.select({ id: blogCategories.id }).from(blogCategories).where(eq(blogCategories.slug, query.categorySlug)).limit(1) : [],
    query.tagSlug ? db.select({ id: blogTags.id }).from(blogTags).where(eq(blogTags.slug, query.tagSlug)).limit(1) : [],
  ]);
  const where = and(
    published,
    category[0] ? eq(blogPosts.categoryId, category[0].id) : undefined,
    tag[0] ? inArray(blogPosts.id, db.select({ id: blogPostTags.postId }).from(blogPostTags).where(eq(blogPostTags.tagId, tag[0].id))) : undefined,
  );
  const [[{ total }], rows] = await Promise.all([
    db.select({ total: count() }).from(blogPosts).where(where),
    db
      .select(summaryColumns)
      .from(blogPosts)
      .leftJoin(blogCategories, eq(blogCategories.id, blogPosts.categoryId))
      .where(where)
      .orderBy(...newestFirst)
      .limit(BLOG_POSTS_PER_PAGE)
      .offset((page - 1) * BLOG_POSTS_PER_PAGE),
  ]);
  return {
    posts: rows.map(toSummary),
    categories: categories.map((c) => ({ ...c, created_at: iso(c.created_at) ?? c.created_at })),
    totalCount: Number(total),
    currentPage: page,
    activeCategory: query.categorySlug,
    activeTag: query.tagSlug,
  };
}
