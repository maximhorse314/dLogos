import { GetServerSideProps } from "next";
import SEOHead from "@/components/SEOHead";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/router";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import type { BlogPost, BlogCategory, BlogTag } from "@/interfaces/blog";
import BlogPostCard from "@/components/blog/BlogPostCard";
import { GoldRingAvatar } from "@/components/v3";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { stripTitleEmphasis } from "@/utils/blogTitle";
import { getAuthor } from "@/lib/blog/authors";

const POSTS_PER_PAGE = 7; // 1 featured + 6 grid

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

interface BlogIndexProps {
  posts: BlogPost[];
  categories: BlogCategory[];
  tags: BlogTag[];
  totalCount: number;
  currentPage: number;
  activeCategory: string | null;
  activeTag: string | null;
}

export default function BlogIndex({
  posts,
  categories,
  tags,
  totalCount,
  currentPage,
  activeCategory,
  activeTag,
}: BlogIndexProps) {
  const router = useRouter();
  const totalPages = Math.max(1, Math.ceil(totalCount / POSTS_PER_PAGE));
  const activeCategoryObj = activeCategory
    ? categories.find((c) => c.slug === activeCategory) ?? null
    : null;

  function pushQuery(updates: Record<string, string | null>) {
    const q: Record<string, string> = {};
    if (activeCategory) q.category = activeCategory;
    if (activeTag) q.tag = activeTag;
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) {
        delete q[key];
      } else {
        q[key] = value;
      }
    }
    if ("category" in updates || "tag" in updates) {
      delete q.page;
    }
    router.push({ pathname: "/blog", query: q }, undefined, { shallow: false });
  }

  const featuredPost = currentPage === 1 && posts.length > 0 ? posts[0] : null;
  const gridPosts = currentPage === 1 && posts.length > 1 ? posts.slice(1) : posts;

  const pillBase =
    "shrink-0 px-4 py-1.5 rounded-full text-sm font-medium font-sans transition-all duration-200";
  const pillActive = "bg-dld-text text-dld-surface shadow-md shadow-dld-text/10";
  const pillInactive =
    "bg-transparent border border-dld-rule/[0.18] text-dld-textSoft hover:text-dld-violet hover:border-dld-violet/40";

  return (
    <>
      {/* SEOHead emits keyed <meta> tags so AppLayout's default tags get
          deduplicated cleanly — social previews show the blog index card. */}
      <SEOHead
        title="Blog | dLogos"
        description="Essays, updates, and notes on better discourse from dLogos."
        ogType="website"
      />

      {/* Editorial background — radial wash works in both themes */}
      <div
        className="min-h-screen bg-dld-surface text-dld-text"
        style={{
          backgroundImage:
            "radial-gradient(circle at 10% 0%, rgb(var(--dld-violet) / 0.06) 0%, transparent 35%), radial-gradient(circle at 95% 8%, rgb(var(--dld-gold-2) / 0.05) 0%, transparent 30%)",
          backgroundAttachment: "fixed",
        }}
      >
        {/* Hero — minimal. Just "Blog" + a short tagline, then filter pills. */}
        <header className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pt-16 sm:pt-20 pb-8 sm:pb-10">
          <h1 className="font-author font-semibold text-[clamp(44px,6vw,64px)] leading-[1.02] tracking-[-0.03em] text-dld-text mb-3">
            Blog
          </h1>
          <p className="font-author text-[18px] sm:text-[19px] leading-[1.5] text-dld-textMute max-w-[55ch] mb-8">
            Essays, updates, and notes on better discourse from dLogos.
          </p>

          {/* Category pills */}
          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => pushQuery({ category: null })}
                className={`${pillBase} ${!activeCategory ? pillActive : pillInactive}`}
              >
                All posts
              </button>
              {[...categories]
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() =>
                      pushQuery({ category: activeCategory === cat.slug ? null : cat.slug })
                    }
                    className={`${pillBase} ${
                      activeCategory === cat.slug ? pillActive : pillInactive
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
            </div>
          )}
        </header>

        <main className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pb-20">
          {posts.length > 0 ? (
            <>
              {/* Active filter eyebrow */}
              {activeCategoryObj && (
                <div className="flex items-center gap-3 mb-6 text-[13px] font-sans font-medium">
                  <span
                    className="h-3 w-0.5 rounded-full"
                    style={{
                      background:
                        "linear-gradient(180deg, rgb(var(--dld-gold-1)), rgb(var(--dld-gold-3)))",
                    }}
                  />
                  <span className="text-dld-textMute">
                    Filtering by{" "}
                    <span className="text-dld-text font-semibold">
                      {activeCategoryObj.name}
                    </span>
                    {" — "}
                    {totalCount} post{totalCount === 1 ? "" : "s"}
                  </span>
                </div>
              )}

              <div className="space-y-12">
                {/* Featured */}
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

                {/* Grid */}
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
            <EmptyState
              activeCategoryName={activeCategoryObj?.name ?? null}
              onClear={() => pushQuery({ category: null, tag: null })}
            />
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-16">
              <button
                onClick={() => pushQuery({ page: String(currentPage - 1) })}
                disabled={currentPage <= 1}
                aria-label="Previous page"
                className="w-9 h-9 rounded-lg flex items-center justify-center border border-dld-rule/[0.18] text-dld-textMute hover:text-dld-text hover:border-dld-rule/[0.32] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                <button
                  key={pageNum}
                  onClick={() => pushQuery({ page: String(pageNum) })}
                  className={`w-9 h-9 rounded-lg text-sm font-medium font-sans transition-all duration-200 ${
                    pageNum === currentPage
                      ? "bg-dld-text text-dld-surface"
                      : "border border-dld-rule/[0.18] text-dld-textMute hover:text-dld-text hover:border-dld-rule/[0.32]"
                  }`}
                >
                  {pageNum}
                </button>
              ))}

              <button
                onClick={() => pushQuery({ page: String(currentPage + 1) })}
                disabled={currentPage >= totalPages}
                aria-label="Next page"
                className="w-9 h-9 rounded-lg flex items-center justify-center border border-dld-rule/[0.18] text-dld-textMute hover:text-dld-text hover:border-dld-rule/[0.32] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </main>
      </div>
    </>
  );
}

/* ─── Featured Post Card ─── */

function FeaturedPostCard({ post }: { post: BlogPost }) {
  const displayDate = post.published_at || post.created_at;
  const plainTitle = stripTitleEmphasis(post.title);

  return (
    <Link href={`/blog/${post.slug}`} className="group block">
      <article className="relative rounded-3xl overflow-hidden">
        <div className="relative w-full aspect-[2.5/1] min-h-[320px]">
          {post.cover_image_url ? (
            <Image
              src={post.cover_image_url}
              alt={plainTitle}
              fill
              className="object-cover transition-transform duration-700 group-hover:scale-[1.02]"
              unoptimized
              priority
              sizes="(max-width: 768px) 100vw, 1100px"
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(135deg, rgb(var(--dld-royal-purple)) 0%, rgb(var(--dld-deep-purple)) 100%)",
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
          {post.cover_image_url && (
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
          )}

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
              <GoldRingAvatar
                name={post.author_name}
                imageUrl={getAuthor(post.author_name).imageUrl}
                size="sm"
              />
              <span className="font-medium text-white">{post.author_name}</span>
              <span className="text-white/40">·</span>
              <time dateTime={displayDate} className="text-white/70">
                {formatDate(displayDate)}
              </time>
            </div>
          </div>
        </div>
      </article>
    </Link>
  );
}

/* ─── Empty state ─── */

function EmptyState({
  activeCategoryName,
  onClear,
}: {
  activeCategoryName: string | null;
  onClear: () => void;
}) {
  return (
    <div className="max-w-xl mx-auto my-10 sm:my-16">
      <div className="rounded-2xl bg-dld-surfaceDeep border-l-[3px] border-dld-violet px-8 py-10 sm:px-10 sm:py-12">
        <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.15em] text-dld-violet mb-3">
          Nothing here yet
        </div>
        <h3 className="font-author text-[28px] sm:text-[32px] font-semibold leading-[1.15] tracking-[-0.02em] text-dld-text mb-4">
          {activeCategoryName
            ? `We haven't published in ${activeCategoryName} yet.`
            : "We haven't published anything yet."}
        </h3>
        <p className="font-author text-[17px] leading-relaxed text-dld-textSoft mb-6">
          New essays land here as the platform grows. In the meantime, browse other
          pillars or head back to the main site.
        </p>
        {activeCategoryName && (
          <button
            onClick={onClear}
            className="inline-flex items-center px-5 py-2 rounded-full text-sm font-sans font-medium bg-dld-text text-dld-surface hover:opacity-90 transition-opacity"
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

export const getServerSideProps: GetServerSideProps<BlogIndexProps> = async ({
  query,
}) => {
  const supabase = createBackendServiceRoleClient();

  const categorySlug = (query.category as string) || null;
  const tagSlug = (query.tag as string) || null;
  const page = Math.max(1, parseInt((query.page as string) || "1", 10) || 1);
  const from = (page - 1) * POSTS_PER_PAGE;
  const to = from + POSTS_PER_PAGE - 1;

  // Build post query
  let postQuery = supabase
    .from("blog_posts")
    .select(
      "*, category:blog_categories(id, name, slug)",
      { count: "exact" }
    )
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .range(from, to);

  // Category filter
  if (categorySlug) {
    const { data: cat } = await supabase
      .from("blog_categories")
      .select("id")
      .eq("slug", categorySlug)
      .single();

    if (cat) {
      postQuery = postQuery.eq("category_id", cat.id);
    }
  }

  // Tag filter — need to get post IDs via join table
  if (tagSlug) {
    const { data: tagRow } = await supabase
      .from("blog_tags")
      .select("id")
      .eq("slug", tagSlug)
      .single();

    if (tagRow) {
      const { data: postTagRows } = await supabase
        .from("blog_post_tags")
        .select("post_id")
        .eq("tag_id", tagRow.id);

      const postIds = (postTagRows || []).map((r: { post_id: string }) => r.post_id);
      if (postIds.length > 0) {
        postQuery = postQuery.in("id", postIds);
      } else {
        const { data: categories } = await supabase
          .from("blog_categories")
          .select("*")
          .order("sort_order", { ascending: true });

        const { data: tags } = await supabase
          .from("blog_tags")
          .select("*")
          .order("name", { ascending: true });

        return {
          props: {
            posts: [],
            categories: categories || [],
            tags: tags || [],
            totalCount: 0,
            currentPage: page,
            activeCategory: categorySlug,
            activeTag: tagSlug,
          },
        };
      }
    }
  }

  const { data: posts, count } = await postQuery;

  // Fetch tags for each post
  const postIds = (posts || []).map((p: { id: string }) => p.id);
  let postTagsMap: Record<string, { id: string; name: string; slug: string }[]> = {};

  if (postIds.length > 0) {
    const { data: postTagRows } = await supabase
      .from("blog_post_tags")
      .select("post_id, tag:blog_tags!tag_id(id, name, slug, created_at)")
      .in("post_id", postIds);

    for (const row of postTagRows || []) {
      const pid = (row as any).post_id;
      const tag = (row as any).tag;
      if (!postTagsMap[pid]) postTagsMap[pid] = [];
      const tagItems = Array.isArray(tag) ? tag : tag ? [tag] : [];
      for (const t of tagItems) {
        if (t) postTagsMap[pid].push(t);
      }
    }
  }

  const enrichedPosts = (posts || []).map((p: any) => ({
    ...p,
    tags: postTagsMap[p.id] || [],
  }));

  const [{ data: categories }, { data: tags }] = await Promise.all([
    supabase
      .from("blog_categories")
      .select("*")
      .order("sort_order", { ascending: true }),
    supabase
      .from("blog_tags")
      .select("*")
      .order("name", { ascending: true }),
  ]);

  return {
    props: {
      posts: enrichedPosts,
      categories: categories || [],
      tags: tags || [],
      totalCount: count || 0,
      currentPage: page,
      activeCategory: categorySlug,
      activeTag: tagSlug,
    },
  };
};
