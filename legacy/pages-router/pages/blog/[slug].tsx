import { GetServerSideProps } from "next";
import Link from "next/link";
import { loadPublishedPostBySlug, loadRelatedPosts } from "@/lib/load-blog";
import type { BlogPost } from "@/interfaces/blog";
import BlogPostContent from "@/components/blog/BlogPostContent";
import BlogPostCard from "@/components/blog/BlogPostCard";
import BlogToc from "@/components/blog/BlogToc";
import { GoldRingAvatar } from "@/components/v3";
import { Clock, ArrowUpRight, Link2 } from "lucide-react";
import { stripTitleEmphasis, renderTitleHtmlWithEmphasis } from "@/utils/blogTitle";
import { getAuthor } from "@/lib/blog/authors";
import SEOHead from "@/components/SEOHead";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import {
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
  mergeJsonLdGraphs,
} from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";
import { useShare } from "@/hooks/useShare";

import Image from "next/image";
function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function estimateReadTime(html: string | null): number {
  if (!html) return 1;
  const text = html
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const words = text.split(" ").length;
  return Math.max(1, Math.round(words / 238));
}

interface BlogPostPageProps {
  post: BlogPost;
  relatedPosts: BlogPost[];
}

export default function BlogPostPage({ post, relatedPosts }: BlogPostPageProps) {
  const displayDate = post.published_at || post.created_at;
  const readTime = estimateReadTime(post.content_html);
  // Plain title for chrome (meta tags, share text, breadcrumbs, JSON-LD).
  // The article H1 alone keeps <em>...</em> for the gold-clipped accent.
  const plainTitle = stripTitleEmphasis(post.title);
  const seoTitle = post.meta_title || plainTitle;
  const seoDescription =
    post.meta_description ||
    post.description ||
    `Read "${plainTitle}" on the dLogos blog.`;
  const shareUrl = `https://dlogos.xyz/blog/${post.slug}`;

  const { share, copied } = useShare({
    target: {
      kind: "content",
      contentType: "blog",
      contentSlug: post.slug,
      title: plainTitle,
      url: shareUrl,
    },
    surface: "blog_post",
    url: shareUrl,
    text: `On dLogos: "${plainTitle}"`,
  });

  return (
    <>
      {/* SEOHead emits keyed <meta> tags so Next.js dedupes against the
          default site-wide SEOHead rendered by AppLayout. Page-level tags
          win for og:title / og:description / og:image / twitter:* so
          social previews (Slack, X, LinkedIn) show the post — not the
          generic dLogos card. */}
      <SEOHead
        title={`${seoTitle} | dLogos Blog`}
        description={seoDescription}
        url={shareUrl}
        canonical={shareUrl}
        image={post.cover_image_url || undefined}
        ogType="article"
        robots={post.status === "draft" ? "noindex, nofollow" : undefined}
      />

      {post.status !== "draft" && (
        <JsonLdScript
          graph={mergeJsonLdGraphs(
            buildBlogPostingJsonLd({
              siteUrl: SITE_URL,
              post: {
                slug: post.slug,
                title: plainTitle,
                description: post.description || post.meta_description,
                author_name: post.author_name,
                published_at: post.published_at,
                updated_at: post.updated_at || post.created_at,
                cover_image_url: post.cover_image_url,
              },
            }),
            buildBreadcrumbJsonLd({
              crumbs: [
                { name: "Home", url: SITE_URL },
                { name: "Blog", url: `${SITE_URL}/blog` },
                { name: plainTitle },
              ],
            }),
          )}
        />
      )}

      <div
        className="min-h-screen bg-dld-surface text-dld-text"
        style={{
          backgroundImage:
            "radial-gradient(circle at 10% 0%, rgb(var(--dld-violet) / 0.06) 0%, transparent 35%), radial-gradient(circle at 95% 8%, rgb(var(--dld-gold-2) / 0.05) 0%, transparent 30%)",
          backgroundAttachment: "fixed",
        }}
      >
        {/* Draft banner */}
        {post.status === "draft" && (
          <div className="bg-amber-500/10 border-b-2 border-amber-500">
            <div className="max-w-[1100px] mx-auto px-6 py-3 flex items-center justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500 text-black">
                Draft
              </span>
              <span className="text-sm font-medium text-amber-600 dark:text-amber-400">
                This post is not published yet. Only people with the link can see it.
              </span>
            </div>
          </div>
        )}

        <article>
          {/* Hero (breadcrumb + pills + title + deck + byline) */}
          <header className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-20 pb-10 sm:pb-14">
            {/* Breadcrumb — visual is intentionally shallow (Blog / Category).
                The H1 below carries the title; the site logo handles "Home".
                Full-depth crumbs still emitted in JSON-LD for SEO. */}
            <nav
              aria-label="Breadcrumb"
              className="text-[13px] font-sans font-medium text-dld-textMute tracking-[0.02em] mb-7"
            >
              <Link href="/blog" className="hover:text-dld-violet transition-colors">
                Blog
              </Link>
              {post.category && (
                <>
                  <span className="mx-2.5 opacity-50">/</span>
                  <span className="text-dld-text">{post.category.name}</span>
                </>
              )}
            </nav>

            {/* Pill row */}
            <div className="flex flex-wrap items-center gap-2.5 mb-6">
              {post.category && (
                <span className="text-[11px] font-sans font-semibold uppercase tracking-[0.1em] px-3 py-1.5 rounded-full bg-dld-text text-dld-surface">
                  {post.category.name}
                </span>
              )}
              {post.tags?.slice(0, 1).map((tag) => (
                <Link
                  key={tag.id}
                  href={`/blog?tag=${tag.slug}`}
                  className="text-[11px] font-sans font-semibold uppercase tracking-[0.1em] px-3 py-1.5 rounded-full bg-dld-violet/[0.12] text-dld-violet border border-dld-violet/[0.22] hover:bg-dld-violet/20 transition-colors"
                >
                  {tag.name}
                </Link>
              ))}
              <span className="inline-flex items-center gap-1.5 text-[11px] font-sans font-medium uppercase tracking-[0.1em] text-dld-textMute">
                <span className="w-1 h-1 rounded-full bg-dld-textMute" />
                {readTime} min read
              </span>
            </div>

            {/* Title — Author serif, large clamp. Authors can use <em>...</em>
                in the stored title to get a gold-clipped italic accent. */}
            <h1
              className="font-author font-semibold leading-[1.02] tracking-[-0.03em] text-dld-text mb-7 max-w-[20ch]"
              style={{ fontSize: "clamp(40px, 6vw, 72px)" }}
              dangerouslySetInnerHTML={{
                __html: renderTitleHtmlWithEmphasis(post.title),
              }}
            />

            {/* Deck */}
            {post.description && (
              <p className="font-author text-[20px] sm:text-[22px] leading-[1.5] text-dld-textSoft max-w-[60ch] mb-12">
                {post.description}
              </p>
            )}

            {/* Byline */}
            <div className="flex items-center gap-4 py-5 border-y border-dld-rule/[0.12]">
              <GoldRingAvatar
                name={post.author_name}
                imageUrl={getAuthor(post.author_name).imageUrl}
                size="md"
              />
              <div className="flex-1">
                <div className="text-[15px] font-sans font-semibold text-dld-text">
                  {post.author_name}
                </div>
                <div className="text-[13px] font-sans text-dld-textMute">
                  <time dateTime={displayDate}>{formatDate(displayDate)}</time>
                  <span className="mx-1.5">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {readTime} min read
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ShareButton
                  onShare={() => share("x")}
                  label="Share on X"
                  icon={
                    <svg
                      viewBox="0 0 24 24"
                      className="w-3.5 h-3.5 fill-current"
                      aria-hidden="true"
                    >
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  }
                />
                <ShareButton
                  onShare={() => share("linkedin")}
                  label="Share on LinkedIn"
                  icon={
                    <svg
                      viewBox="0 0 24 24"
                      className="w-3.5 h-3.5 fill-current"
                      aria-hidden="true"
                    >
                      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                    </svg>
                  }
                />
                <CopyLinkButton onShare={() => share("copy_link")} copied={copied} />
              </div>
            </div>
          </header>

          {/* Optional hero visual: render the cover image in a framed card. */}
          {post.cover_image_url && (
            <section className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 mb-12 sm:mb-20">
              <div className="relative w-full aspect-[2.5/1] min-h-[300px] rounded-3xl overflow-hidden shadow-2xl shadow-dld-violet/10">
                <Image
                  src={post.cover_image_url}
                  alt={plainTitle}
                  fill
                  sizes="(min-width: 1100px) 1100px, 100vw"
                  className="object-cover"
                  priority
                />
              </div>
            </section>
          )}

          {/* Two-column layout: sticky ToC + article body */}
          <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pb-20 grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-x-16 gap-y-10 items-start">
            <BlogToc containerSelector="#blog-article-body" />

            <div id="blog-article-body" className="max-w-[680px]">
              {post.content_html ? (
                <BlogPostContent html={post.content_html} />
              ) : (
                <p className="font-author text-dld-textMute italic">
                  This post has no content yet.
                </p>
              )}

              {/* CTA card */}
              <CtaCard />

              {/* Author bio */}
              <AuthorBio authorName={post.author_name} />
            </div>
          </div>

          {/* Related posts */}
          {relatedPosts.length > 0 && (
            <section className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 border-t border-dld-rule/[0.12]">
              <div className="text-[12px] font-sans font-semibold uppercase tracking-[0.15em] text-dld-textMute mb-5">
                Keep reading
              </div>
              <h2 className="font-author text-[28px] sm:text-[36px] font-semibold tracking-[-0.02em] text-dld-text mb-10">
                More from the journal
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
                {relatedPosts.map((rp, i) => (
                  <BlogPostCard key={rp.id} post={rp} index={i} />
                ))}
              </div>
            </section>
          )}
        </article>
      </div>
    </>
  );
}

/* ──────────────────────────────────────────────────────────────────────── */

function ShareButton({
  onShare,
  label,
  icon,
}: {
  onShare: () => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onShare}
      className="w-9 h-9 grid place-items-center rounded-full border border-dld-rule/[0.18] text-dld-textSoft hover:text-dld-violet hover:border-dld-violet hover:bg-dld-violet/[0.08] transition-all"
    >
      {icon}
    </button>
  );
}

function CopyLinkButton({ onShare, copied }: { onShare: () => void; copied: boolean }) {
  return (
    <button
      type="button"
      aria-label={copied ? "Link copied" : "Copy link"}
      onClick={onShare}
      className="w-9 h-9 grid place-items-center rounded-full border border-dld-rule/[0.18] text-dld-textSoft hover:text-dld-violet hover:border-dld-violet hover:bg-dld-violet/[0.08] transition-all"
    >
      <Link2 className="w-3.5 h-3.5" />
    </button>
  );
}

function CtaCard() {
  return (
    <div
      className="relative my-20 px-8 sm:px-10 py-12 sm:py-14 rounded-3xl text-center overflow-hidden"
      style={{
        background:
          "linear-gradient(180deg, rgb(var(--dld-text)) 0%, rgb(var(--dld-text)) 100%)",
      }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(circle at 50% 0%, rgb(var(--dld-violet) / 0.25) 0%, transparent 60%)",
        }}
      />
      <h3 className="relative font-author text-[28px] sm:text-[32px] font-semibold tracking-[-0.02em] text-dld-surface mb-3">
        Vote on a podcast you love.
      </h3>
      <p className="relative font-author text-[16px] text-dld-surface/70 max-w-[50ch] mx-auto mb-7">
        Find the show, nominate the guest, ask the question that&apos;s been sitting in
        your head. Add yours to the demand signal.
      </p>
      <Link
        href="/podcasts"
        className="relative inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-[15px] font-sans font-semibold bg-dld-violet text-white shadow-[0_8px_24px_rgb(var(--dld-violet)/0.4)] hover:-translate-y-0.5 transition-transform"
      >
        Open the app
        <ArrowUpRight className="w-4 h-4" />
      </Link>
    </div>
  );
}

function AuthorBio({ authorName }: { authorName: string }) {
  return (
    <div className="flex items-start gap-5 p-8 rounded-2xl bg-dld-surfaceDeep mt-14">
      <GoldRingAvatar
        name={authorName}
        imageUrl={getAuthor(authorName).imageUrl}
        size="md"
      />
      <div className="flex-1 font-sans">
        <div className="text-[16px] font-bold text-dld-text">{authorName}</div>
        <div className="text-[13px] text-dld-textMute mb-3">
          Contributor, dLogos
        </div>
        <p className="text-[14px] text-dld-textSoft leading-relaxed">
          Writing about how structured audience demand reshapes podcasting, media,
          and discourse — one nominated conversation at a time.
        </p>
      </div>
    </div>
  );
}

export const getServerSideProps: GetServerSideProps<BlogPostPageProps> = async ({
  params,
}) => {
  const slug = params?.slug as string;
  if (!slug) return { notFound: true };
  const post = await loadPublishedPostBySlug(slug);
  if (!post) return { notFound: true };
  const relatedPosts = await loadRelatedPosts(post, 3);
  return { props: { post, relatedPosts } };
};
