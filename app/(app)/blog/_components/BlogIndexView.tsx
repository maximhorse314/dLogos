import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BLOG_POSTS_PER_PAGE, type BlogIndexData, type BlogPostSummary } from "@/services/blog";
import { stripTitleEmphasis } from "@/utils/blogTitle";
import { getAuthor } from "@/lib/blog/authors";
import { renderableImage } from "@/lib/images/renderable";
import { GoldRingAvatar } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { swapCurrent } from "@/app/_shared/primitives/delegated";
import { blogIndexHref, type BlogIndexState } from "../_lib/indexState";
import { BlogPostCard } from "./BlogPostCard";

/**
 * `/blog`'s list region: the category pills, the posts and the pager (markup and classes of
 * `pages/blog/index.tsx`). The pills and the pager are links to the same URLs (`blogIndexHref` =
 * the original `pushQuery`) that swap the region in place (`SwapRegion`); a disabled prev/next
 * stays a disabled `<button>`.
 */

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

const pillBase = "shrink-0 px-4 py-1.5 rounded-full text-sm font-medium font-sans transition-all duration-200";
const pillActive = "bg-dld-text text-dld-surface shadow-md shadow-dld-text/10";
const pillInactive =
  "bg-transparent border border-dld-rule/[0.18] text-dld-textSoft hover:text-dld-violet hover:border-dld-violet/40";

const pagerArrow =
  "w-9 h-9 rounded-lg flex items-center justify-center border border-dld-rule/[0.18] text-dld-textMute hover:text-dld-text hover:border-dld-rule/[0.32] transition-colors disabled:opacity-30 disabled:cursor-not-allowed";

/** The index's URL state as the swap region keys it (`""` for no filter). */
export type BlogSwapState = { category: string; tag: string; page: number };

type Filters = Pick<BlogIndexState, "category" | "tag">;

/** A filter or page link: a real link without JavaScript, a swap of the list with it (`SwapRegion`). */
function SwapLink({
  state,
  to,
  className,
  children,
  ...rest
}: {
  state: Filters;
  to: Partial<Record<"category" | "tag" | "page", string | null>>;
  className: string;
  children: React.ReactNode;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "className">) {
  const href = blogIndexHref(state, to);
  const next = new URL(href, "http://local").searchParams;
  const target: BlogSwapState = { category: next.get("category") ?? "", tag: next.get("tag") ?? "", page: Number(next.get("page") ?? 1) };
  const patch = `category=${encodeURIComponent(target.category)}&tag=${encodeURIComponent(target.tag)}&page=${target.page > 1 ? target.page : ""}`;
  return (
    <a
      href={href}
      className={className}
      data-swap={JSON.stringify(target)}
      data-swap-href={patch}
      data-swap-scroll={to.page !== undefined ? "" : undefined}
      {...rest}
    >
      {children}
    </a>
  );
}

/**
 * The swappable part of `/blog` for one state. The default state (all posts, page 1) is built in
 * the daily tier; a filter or a page is the same component returned by `loadBlogBody`
 * (`_lib/sectionActions.tsx`).
 */
export function BlogBody({ data }: { data: BlogIndexData }) {
  const { posts, categories, totalCount, currentPage, activeCategory, activeTag } = data;
  const state = { category: activeCategory, tag: activeTag };
  const totalPages = Math.max(1, Math.ceil(totalCount / BLOG_POSTS_PER_PAGE));
  const activeCategoryObj = activeCategory ? (categories.find((c) => c.slug === activeCategory) ?? null) : null;

  const featuredPost = currentPage === 1 && posts.length > 0 ? posts[0] : null;
  const gridPosts = currentPage === 1 && posts.length > 1 ? posts.slice(1) : posts;

  return (
    <div {...swapCurrent({ category: activeCategory ?? "", tag: activeTag ?? "", page: currentPage })} {...skeletonTarget("blog-list")}>
      {/* Category pills */}
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pb-8 sm:pb-10">
        {categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <SwapLink state={state} to={{ category: null }} className={`${pillBase} ${!activeCategory ? pillActive : pillInactive}`}>
              All posts
            </SwapLink>
            {[...categories]
              .sort((a, b) => a.sort_order - b.sort_order)
              .map((cat) => (
                <SwapLink
                  key={cat.id}
                  state={state}
                  to={{ category: activeCategory === cat.slug ? null : cat.slug }}
                  className={`${pillBase} ${activeCategory === cat.slug ? pillActive : pillInactive}`}
                >
                  {cat.name}
                </SwapLink>
              ))}
          </div>
        )}
      </div>

      <main className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pb-20 transition-opacity group-data-[loading]/swap:opacity-60">
        {posts.length > 0 ? (
          <>
            {/* Active filter eyebrow */}
            {activeCategoryObj && (
              <div className="flex items-center gap-3 mb-6 text-[13px] font-sans font-medium">
                <span
                  className="h-3 w-0.5 rounded-full"
                  style={{ background: "linear-gradient(180deg, rgb(var(--dld-gold-1)), rgb(var(--dld-gold-3)))" }}
                />
                <span className="text-dld-textMute">
                  Filtering by <span className="text-dld-text font-semibold">{activeCategoryObj.name}</span>
                  {" — "}
                  {totalCount} post{totalCount === 1 ? "" : "s"}
                </span>
              </div>
            )}

            <div className="space-y-12">
              {featuredPost && <FeaturedPostCard post={featuredPost} />}

              {/* Section divider with diamond between featured and grid */}
              {featuredPost && gridPosts.length > 0 && (
                <div className="relative h-px bg-dld-rule/[0.12] my-2">
                  <span
                    aria-hidden
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-4 text-[10px] text-dld-violet bg-dld-surface"
                  >
                    ◆
                  </span>
                </div>
              )}

              {gridPosts.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
                  {gridPosts.map((post, i) => (
                    <BlogPostCard key={post.id} post={post} index={i} />
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <EmptyState activeCategoryName={activeCategoryObj?.name ?? null} state={state} />
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-16">
            {currentPage <= 1 ? (
              <button type="button" disabled aria-label="Previous page" className={pagerArrow}>
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <SwapLink state={state} to={{ page: String(currentPage - 1) }} aria-label="Previous page" className={pagerArrow}>
                <ChevronLeft className="w-4 h-4" />
              </SwapLink>
            )}

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
              <SwapLink
                key={pageNum}
                state={state}
                to={{ page: String(pageNum) }}
                aria-current={pageNum === currentPage ? "page" : undefined}
                className={`w-9 h-9 rounded-lg text-sm font-medium font-sans transition-all duration-200 flex items-center justify-center ${
                  pageNum === currentPage
                    ? "bg-dld-text text-dld-surface"
                    : "border border-dld-rule/[0.18] text-dld-textMute hover:text-dld-text hover:border-dld-rule/[0.32]"
                }`}
              >
                {pageNum}
              </SwapLink>
            ))}

            {currentPage >= totalPages ? (
              <button type="button" disabled aria-label="Next page" className={pagerArrow}>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <SwapLink state={state} to={{ page: String(currentPage + 1) }} aria-label="Next page" className={pagerArrow}>
                <ChevronRight className="w-4 h-4" />
              </SwapLink>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

/** The list region while its default state streams in: the pills, the featured card and a row of
 *  three (the reference index: four posts on staging, 2026-10-10). */
export function BlogBodySkeleton() {
  return (
    <div aria-hidden="true" className="h-[1891px] overflow-hidden md:h-[1067px]" {...skeletonId("blog-list")}>
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pb-8 sm:pb-10">
        <div className="flex flex-wrap items-center gap-2">
          {[88, 104, 96, 120, 92].map((w) => (
            <Bone key={w} className="h-[34px] rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="space-y-12">
          <Bone className="w-full aspect-[2.5/1] min-h-[320px] rounded-3xl" />
          <div className="h-px my-2" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="space-y-4">
                <Bone className="w-full aspect-[16/10] rounded-xl" />
                <Bone className="h-3 w-20 rounded-full" />
                <Bone className="h-6 w-4/5 rounded-full" />
                <Bone className="h-4 w-full rounded-full" />
                <Bone className="h-4 w-2/3 rounded-full" />
                <div className="flex items-center gap-3">
                  <Bone className="h-8 w-8 rounded-full" />
                  <Bone className="h-3 w-40 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Featured Post Card ─── */

function FeaturedPostCard({ post }: { post: BlogPostSummary }) {
  const displayDate = post.published_at || post.created_at;
  const plainTitle = stripTitleEmphasis(post.title);
  const cover = renderableImage(post.cover_image_url, "show");

  return (
    <SiteLink href={`/blog/${post.slug}`} className="group block">
      <article className="relative rounded-3xl overflow-hidden">
        <div className="relative w-full aspect-[2.5/1] min-h-[320px]">
          {cover ? (
            <Image
              src={cover}
              alt={plainTitle}
              fill
              className="object-cover transition-transform duration-700 group-hover:scale-[1.02]"
              fetchPriority="high"
              loading="eager"
              sizes="(max-width: 768px) 100vw, 1100px"
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background: "linear-gradient(135deg, rgb(var(--dld-royal-purple)) 0%, rgb(var(--dld-deep-purple)) 100%)",
              }}
            >
              {/* Subtle violet+gold radial overlay to match mock hero card */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "radial-gradient(circle at 80% 20%, rgb(var(--dld-violet) / 0.4) 0%, transparent 50%), radial-gradient(circle at 20% 90%, rgb(var(--dld-gold-2) / 0.15) 0%, transparent 40%)",
                }}
              />
            </div>
          )}

          {/* Overlay (only when there's a real image) for text legibility */}
          {cover && <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />}

          {/* Content overlay */}
          <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-8 md:p-12">
            {/* Eyebrow + category */}
            <div className="flex items-center gap-3 mb-3">
              <span className="text-[11px] font-sans font-semibold uppercase tracking-[0.2em] text-dld-goldInk">
                Featured
              </span>
              {post.category && (
                <>
                  <span className="text-white/40">/</span>
                  <span className="text-[11px] font-sans font-semibold uppercase tracking-[0.15em] text-white/80">
                    {post.category.name}
                  </span>
                </>
              )}
            </div>

            <h2 className="font-author font-semibold text-[28px] sm:text-[36px] md:text-[44px] leading-[1.05] tracking-[-0.025em] text-white mb-4 max-w-3xl line-clamp-2">
              {plainTitle}
            </h2>

            {post.description && (
              <p className="font-author text-[16px] sm:text-[18px] leading-relaxed text-white/80 line-clamp-2 mb-6 max-w-2xl">
                {post.description}
              </p>
            )}

            <div className="flex items-center gap-3 text-[13px] font-sans">
              <GoldRingAvatar name={post.author_name} imageUrl={getAuthor(post.author_name).imageUrl} size="sm" />
              <span className="font-medium text-white">{post.author_name}</span>
              <span className="text-white/40">·</span>
              <time dateTime={displayDate} className="text-white/70">
                {formatDate(displayDate)}
              </time>
            </div>
          </div>
        </div>
      </article>
    </SiteLink>
  );
}

/* ─── Empty state ─── */

function EmptyState({ activeCategoryName, state }: { activeCategoryName: string | null; state: Filters }) {
  return (
    <div className="max-w-xl mx-auto my-10 sm:my-16">
      <div className="rounded-2xl bg-dld-surfaceDeep border-l-[3px] border-dld-violet px-8 py-10 sm:px-10 sm:py-12">
        <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.15em] text-dld-violet mb-3">
          Nothing here yet
        </div>
        <h3 className="font-author text-[28px] sm:text-[32px] font-semibold leading-[1.15] tracking-[-0.02em] text-dld-text mb-4">
          {activeCategoryName ? `We haven't published in ${activeCategoryName} yet.` : "We haven't published anything yet."}
        </h3>
        <p className="font-author text-[17px] leading-relaxed text-dld-textSoft mb-6">
          New essays land here as the platform grows. In the meantime, browse other pillars or head back to the main site.
        </p>
        {activeCategoryName && (
          <SwapLink
            state={state}
            to={{ category: null, tag: null }}
            className="inline-flex items-center px-5 py-2 rounded-full text-sm font-sans font-medium bg-dld-text text-dld-surface hover:opacity-90 transition-opacity"
          >
            Clear filters
          </SwapLink>
        )}
      </div>
    </div>
  );
}
