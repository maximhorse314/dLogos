import { cache } from "react";
import type { BlogPost } from "@/interfaces/blog";
import type { BlogPostSummary } from "@/services/blog";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { timedQuery } from "@/app/_shared/lib/timing";
import { inRuntimeSave } from "@/app/_shared/lib/renderKind";
import { inWave2, startWave1 } from "@/app/_shared/lib/waves";
import { blogPostGateCached, relatedPostsCached } from "../../_lib/reads";

/**
 * The post page's reads, `cache()`-wrapped and keyed by the slug (a primitive), so
 * `generateMetadata` and every region share one promise each.
 *
 * Two waves (docs/playbooks/services.md §4): both reads take the slug and resolve the post inside
 * their own statement, so neither waits for the other's ids. The gate is wave 1 (the first region to ask
 * starts it: the head and the skeleton fit, before "Keep reading"); "Keep reading" starts once it has
 * settled (`inWave2`). Each region awaits only its own.
 *
 * - **Gate** = the post itself (`services/blog` `getBlogPostGate`, one statement; daily tier for a
 *   published post, seconds for a draft or a miss). It answers the 404, the `<head>` and the hero and
 *   body. A failed read is `unavailable`, never a 404: the head degrades and the regions show their
 *   failed state (`page.tsx`).
 * - **Related** (`listRelatedPostsBySlug`: the post's category found in the same statement) streams
 *   into its own Suspense below the article; it degrades to none.
 */

export type BlogPostGate = { kind: "ok"; post: BlogPost } | { kind: "missing" } | { kind: "unavailable" };

const log = (slug: string) => ({ page: "blog-post", slug });

export const loadBlogPostGate = cache(async (slug: string): Promise<BlogPostGate> => {
  try {
    const read = await timedQuery("gate", startWave1(() => blogPostGateCached(slug)), log(slug));
    if (!read) return { kind: "unavailable" };
    return read.post ? { kind: "ok", post: read.post } : { kind: "missing" };
  } catch (error) {
    rethrowNextErrors(error);
    // While the URL's page is saved, a failed read fails the save (docs/playbooks/caching.md §1).
    if (inRuntimeSave()) throw error;
    console.error("[blog-post] gate failed", error);
    return { kind: "unavailable" };
  }
});

export const loadRelated = cache(async (slug: string): Promise<BlogPostSummary[]> => {
  try {
    return (await inWave2(() => timedQuery("related", relatedPostsCached(slug), log(slug)))) ?? [];
  } catch (error) {
    rethrowNextErrors(error);
    if (inRuntimeSave()) throw error;
    console.error("[blog-post] related failed", error);
    return [];
  }
});
