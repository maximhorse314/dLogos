import { Suspense } from "react";
import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { EDITORIAL_BACKDROP } from "./_components/BlogPostCard";
import { BlogBody, BlogBodySkeleton } from "./_components/BlogIndexView";
import { loadBlogIndexDefault } from "./_lib/reads";
import { loadBlogBody } from "./_lib/sectionActions";

/**
 * /blog: built at deploy and refreshed daily (`cacheLife("daily")`, docs/routes/blog.md). The
 * frame (the title and tagline) is static; the list region (pills, posts, pager) is its own
 * `<Suspense>` with a skeleton of its size, filled with the default state at build. A
 * `?category=` / `?tag=` / `?page=` URL is applied in the browser through `loadBlogBody`
 * (`SwapRegion`), so the page never reads the query string.
 */

export const metadata: Metadata = pageMetadata({
  title: "Blog | dLogos",
  description: "Essays, updates, and notes on better discourse from dLogos.",
  ogType: "website",
  url: `${SITE_URL}/blog`,
});

async function BlogList() {
  return (
    <SwapRegion action={loadBlogBody} urlState={{ section: null, keys: ["category", "tag", "page"] }}>
      <BlogBody data={await loadBlogIndexDefault()} />
    </SwapRegion>
  );
}

export default function BlogIndexPage() {
  return (
    <div className="min-h-screen bg-dld-surface text-dld-text" style={EDITORIAL_BACKDROP}>
      <header className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pt-16 sm:pt-20">
        <h1 className="font-author font-semibold text-[clamp(44px,6vw,64px)] leading-[1.02] tracking-[-0.03em] text-dld-text mb-3">
          Blog
        </h1>
        <p className="font-author text-[18px] sm:text-[19px] leading-[1.5] text-dld-textMute max-w-[55ch] mb-8">
          Essays, updates, and notes on better discourse from dLogos.
        </p>
      </header>
      <Suspense fallback={<BlogBodySkeleton />}>
        <BlogList />
      </Suspense>
    </div>
  );
}
