import { cache } from "react";
import { cacheLife } from "next/cache";
import { callService } from "@/lib/services/callService";
import { getBlogPostGate, listBlogPosts, listRelatedPostsBySlug, type BlogIndexData, type BlogIndexQuery, type BlogPostSummary } from "@/services/blog";
import type { BlogPost } from "@/interfaces/blog";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/**
 * THE BLOG'S READS, in the daily tier (`cacheLife("daily")`, docs/playbooks/caching.md §4): built at
 * deploy and refreshed once a day, so a new post shows within a day, through `services/blog`
 * (Drizzle) and `callService`. A failed read is `null`, held for seconds (`nullOnFailure`); the callers decide.
 *
 * The gate holds a published post for the day and a draft or a miss for seconds: a draft is
 * previewed by link and must flip to `index` the moment it is published, and a miss is never a
 * 404 held for a day (docs/playbooks/services.md §10).
 */

const LOG = { page: "blog" };

async function gateRead(slug: string): Promise<BlogPost | null> {
  return (await callService(getBlogPostGate, slug)).data;
}

/** The post (`post: null` for a miss), or `null` when the read failed. */
export async function blogPostGateCached(slug: string): Promise<{ post: BlogPost | null } | null> {
  "use cache";
  const read = await nullOnFailure("post", async () => ({ post: await gateRead(slug) }), { ...LOG, slug });
  if (read?.post?.status === "published") cacheLife("daily");
  else cacheLife("seconds");
  return read;
}

/** A post's "Keep reading", keyed by its slug (the post found inside the statement), so it is read beside the gate, not after it. */
export async function relatedPostsCached(slug: string): Promise<BlogPostSummary[] | null> {
  "use cache";
  cacheLife("daily");
  return nullOnFailure("related", () => readRelated(slug), { ...LOG, slug });
}

async function readRelated(slug: string): Promise<BlogPostSummary[]> {
  return (await callService(listRelatedPostsBySlug, { slug, limit: 3 })).data;
}

/** One page of published posts, newest first, uncached: the index's read, and the saved post page's pick. */
export async function readBlogIndex(query: BlogIndexQuery): Promise<BlogIndexData> {
  return (await callService(listBlogPosts, query)).data;
}

/** One page of the index (the default state at build; a filter or page through the swap action). */
export async function blogIndexCached(categorySlug: string | null, tagSlug: string | null, page: number): Promise<BlogIndexData | null> {
  "use cache";
  cacheLife("daily");
  return nullOnFailure("index", () => readBlogIndex({ categorySlug, tagSlug, page }), { ...LOG, categorySlug, tagSlug, pageNumber: page });
}

export const DEFAULT_INDEX = { category: null, tag: null, page: 1 } as const;

const read = createDeployRead("blog");

export const EMPTY_INDEX: BlogIndexData = { posts: [], categories: [], totalCount: 0, currentPage: 1, activeCategory: null, activeTag: null };

/** The default state, built at deploy; a failed build read is read again per request, then empty. */
export const loadBlogIndexDefault = cache(() =>
  read("index", () => blogIndexCached(DEFAULT_INDEX.category, DEFAULT_INDEX.tag, DEFAULT_INDEX.page), EMPTY_INDEX),
);
