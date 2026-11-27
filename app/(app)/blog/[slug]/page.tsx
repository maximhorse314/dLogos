import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { SectionFailed } from "@/app/_shared/primitives/SectionSkeleton";
import { EDITORIAL_BACKDROP } from "../_components/BlogPostCard";
import { loadBlogPostGate } from "./_lib/loaders";
import { postMetadata, unavailableMetadata } from "./_lib/metadata";
import { RelatedPosts, RelatedPostsSkeleton } from "./_components/PostParts";
import { ActionHost } from "./_components/ActionHost";
import { BodyRegion, BodySkeleton, HeadRegion, HeroRegion, HeroSkeleton, SkeletonFitRegion, decodeSegment } from "./_components/regions";
// The editorial prose styles, for this route only (the Pages tree imports the
// same file from `_app.tsx`). Every rule is scoped under `.blog-prose`.
import "@/styles/blog-prose.css";

/**
 * /blog/[slug]: frame first, daily tier (docs/routes/blog.md, docs/playbooks/page.md).
 *
 * - The default export is synchronous and renders the static frame; each region (head, hero,
 *   body, "Keep reading") awaits `params` and the gate inside its own `<Suspense>` with a
 *   skeleton of its size.
 * - `generateMetadata` runs the gate and calls `notFound()` for a missing post: a real 404 for
 *   HTML-limited bots, 200 + noindex for browsers. A failed gate is never a 404 or an error page:
 *   the head comes from the URL alone and the hero shows its failed state (`unavailableMetadata`).
 * - One wave: the gate and "Keep reading" both take the slug (`_lib/loaders.ts`).
 * - A published post is cached for the day; a draft (previewable by link, noindex, no JSON-LD)
 *   for seconds, so publishing it shows at once.
 */

type RouteProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const slug = decodeSegment((await params).slug);
  const gate = await loadBlogPostGate(slug);
  // HTML-limited bots wait for metadata, so this is a real 404 for them (docs/playbooks/page.md §10).
  if (gate.kind === "missing") notFound();
  if (gate.kind === "unavailable") return unavailableMetadata(slug);
  return postMetadata(gate.post);
}

/** One real post prerendered at build turns on saved pages for every other post
 *  (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.blogPost.params();
}

async function RelatedRegion({ params }: RouteProps) {
  return <RelatedPosts slug={decodeSegment((await params).slug)} />;
}

export default function BlogPostPage({ params }: RouteProps) {
  return (
    <>
      {/* JSON-LD: no output on the page. */}
      <Suspense>
        <HeadRegion params={params} />
      </Suspense>
      <ActionHost />
      {/* A <style> that fits the static skeletons to the post (no box of its own). */}
      <Suspense>
        <SkeletonFitRegion params={params} />
      </Suspense>

      <div data-blog-post className="min-h-screen bg-dld-surface text-dld-text" style={EDITORIAL_BACKDROP}>
        <article>
          <Suspense fallback={<HeroSkeleton />}>
            <HeroRegion params={params} />
          </Suspense>
          <Suspense fallback={<BodySkeleton />}>
            <BodyRegion params={params} />
          </Suspense>
          <SectionErrorBoundary sectionId="related" fallback={<SectionFailed title="More posts" />}>
            <Suspense fallback={<RelatedPostsSkeleton />}>
              <RelatedRegion params={params} />
            </Suspense>
          </SectionErrorBoundary>
        </article>
      </div>
    </>
  );
}
