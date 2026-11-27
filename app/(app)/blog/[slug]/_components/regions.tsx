import Image from "next/image";
import { notFound } from "next/navigation";
import { Clock } from "lucide-react";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { stripTitleEmphasis, renderTitleHtmlWithEmphasis } from "@/utils/blogTitle";
import { getAuthor } from "@/lib/blog/authors";
import { renderableImage } from "@/lib/images/renderable";
import type { BlogPost } from "@/interfaces/blog";
import { GoldRingAvatar } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone, SectionFailed, TextBone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import type { ShareSpec } from "@/app/_shared/primitives/delegated";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { loadBlogPostGate, loadRelated } from "../_lib/loaders";
import { BLOG_FIT_ID, BLOG_FIT_ROOT, blogFitVars } from "../_lib/skeletonFit";
import { postJsonLd } from "../_lib/metadata";
import { demoteH1s, estimateReadTime, extractToc } from "../_lib/content";
import { AuthorBio, BlogPostContent, CtaCard, ShareButtons } from "./PostParts";
import { BlogToc } from "./BlogToc";

/**
 * THE POST PAGE'S REGIONS. Each awaits `params` and the gate inside its own `<Suspense>`
 * (`page.tsx`), so the frame is static and every region is in the saved page. A missing post is a
 * 404 from every region (the same `notFound()` as `generateMetadata`); a failed gate is never a 404:
 * the hero shows its failed state and the head and body render nothing (docs/playbooks/page.md §2).
 */

type Params = Promise<{ slug: string }>;

export function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** The post, or `null` when the gate could not be read (logged by the loader). */
async function post(params: Params): Promise<BlogPost | null> {
  const gate = await loadBlogPostGate(decodeSegment((await params).slug));
  if (gate.kind === "missing") notFound();
  return gate.kind === "ok" ? gate.post : null;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

const HEADER = "max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-20 pb-10 sm:pb-14";
const BODY_GRID = "max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 pb-20 grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-x-16 gap-y-10 items-start";

/** JSON-LD for a published post: no output on the page. */
export async function HeadRegion({ params }: { params: Params }) {
  const p = await post(params);
  const jsonLd = p && postJsonLd(p);
  if (!jsonLd) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(jsonLd)) }} />;
}

/** The post's skeleton fit: the hero, body and "Keep reading" skeletons sized for this post, as CSS
 *  variables on the page root (`_lib/skeletonFit.ts` over the shared `app/_shared/lib/skeletonFit.ts`).
 *  Under 500 B, so the saved page carries it inline. Nothing for a missing or unreadable post (its
 *  regions render a 404 or their failed state). */
export async function SkeletonFitRegion({ params }: { params: Params }) {
  const slug = decodeSegment((await params).slug);
  const [gate, related] = await Promise.all([loadBlogPostGate(slug), loadRelated(slug)]);
  if (gate.kind !== "ok") return null;
  return <SkeletonFitStyle root={BLOG_FIT_ROOT} id={BLOG_FIT_ID} vars={blogFitVars(gate.post, related, estimateReadTime(gate.post.content_html))} />;
}

/** The draft banner, breadcrumb, pills, title, deck, byline and cover. */
export async function HeroRegion({ params }: { params: Params }) {
  const p = await post(params);
  if (!p) {
    return (
      <div {...skeletonTarget("blog-hero")}>
        <header className={HEADER}>
          <SectionFailed title="This post" />
        </header>
      </div>
    );
  }
  const displayDate = p.published_at || p.created_at;
  const readTime = estimateReadTime(p.content_html);
  // Plain title for chrome (share text, alt text); the H1 keeps <em>…</em> for the gold accent.
  const plainTitle = stripTitleEmphasis(p.title);
  const shareUrl = `https://dlogos.xyz/blog/${p.slug}`;
  const shareSpec: ShareSpec = {
    url: shareUrl,
    text: `On dLogos: "${plainTitle}"`,
    target: { kind: "content", contentType: "blog", contentSlug: p.slug, title: plainTitle, url: shareUrl },
    surface: "blog_post",
  };
  const cover = renderableImage(p.cover_image_url, "show");

  return (
    <div {...skeletonTarget("blog-hero")}>
      {p.status === "draft" && (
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

      <header className={HEADER}>
        {/* Breadcrumb: visually shallow (Blog / Category); full depth is in the JSON-LD. */}
        <nav aria-label="Breadcrumb" className="text-[13px] font-sans font-medium text-dld-textMute tracking-[0.02em] mb-7">
          <SiteLink href="/blog" className="hover:text-dld-violet transition-colors">
            Blog
          </SiteLink>
          {p.category && (
            <>
              <span className="mx-2.5 opacity-50">/</span>
              <span className="text-dld-text">{p.category.name}</span>
            </>
          )}
        </nav>

        <div className="flex flex-wrap items-center gap-2.5 mb-6">
          {p.category && (
            <span className="text-[11px] font-sans font-semibold uppercase tracking-[0.1em] px-3 py-1.5 rounded-full bg-dld-text text-dld-surface">
              {p.category.name}
            </span>
          )}
          {p.tags?.slice(0, 1).map((tag) => (
            <SiteLink
              key={tag.id}
              href={`/blog?tag=${tag.slug}`}
              className="text-[11px] font-sans font-semibold uppercase tracking-[0.1em] px-3 py-1.5 rounded-full bg-dld-violet/[0.12] text-dld-violet border border-dld-violet/[0.22] hover:bg-dld-violet/20 transition-colors"
            >
              {tag.name}
            </SiteLink>
          ))}
          <span className="inline-flex items-center gap-1.5 text-[11px] font-sans font-medium uppercase tracking-[0.1em] text-dld-textMute">
            <span className="w-1 h-1 rounded-full bg-dld-textMute" />
            {readTime} min read
          </span>
        </div>

        <h1
          className="font-author font-semibold leading-[1.02] tracking-[-0.03em] text-dld-text mb-7 max-w-[20ch]"
          style={{ fontSize: "clamp(40px, 6vw, 72px)" }}
          dangerouslySetInnerHTML={{ __html: renderTitleHtmlWithEmphasis(p.title) }}
        />

        {p.description && (
          <p className="font-author text-[20px] sm:text-[22px] leading-[1.5] text-dld-textSoft max-w-[60ch] mb-12">{p.description}</p>
        )}

        <div className="flex items-center gap-4 py-5 border-y border-dld-rule/[0.12]">
          <GoldRingAvatar name={p.author_name} imageUrl={getAuthor(p.author_name).imageUrl} size="md" />
          <div className="flex-1">
            <div className="text-[15px] font-sans font-semibold text-dld-text">{p.author_name}</div>
            <div className="text-[13px] font-sans text-dld-textMute">
              <time dateTime={displayDate}>{formatDate(displayDate)}</time>
              <span className="mx-1.5">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {readTime} min read
              </span>
            </div>
          </div>
          <ShareButtons spec={shareSpec} />
        </div>
      </header>

      {cover && (
        <section className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 mb-12 sm:mb-20">
          <div className="relative w-full aspect-[2.5/1] min-h-[300px] rounded-3xl overflow-hidden shadow-2xl shadow-dld-violet/10">
            <Image src={cover} alt={plainTitle} fill sizes="(min-width: 1100px) 1100px, 100vw" className="object-cover" fetchPriority="high" loading="eager" />
          </div>
        </section>
      )}
    </div>
  );
}

/** Lines of `count` rows `rowClass` tall, clipped at `boxClass` (a height from the fit's line count). */
function LineBones({ boxClass, rowClass, boneClass, rows }: { boxClass: string; rowClass: string; boneClass: string; rows: number }) {
  const widths = ["w-full", "w-11/12", "w-3/4", "w-full", "w-5/6", "w-2/3"];
  return (
    <div className={`overflow-hidden ${boxClass}`}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`flex items-center ${rowClass}`}>
          <Bone className={`${boneClass} ${widths[i % widths.length]}`} />
        </div>
      ))}
    </div>
  );
}

/**
 * The hero while it streams: its height, the title's and deck's lines, the draft banner and the cover
 * come from the post's skeleton fit (`--sk-bh-*`, `--sk-tt-*`, `--sk-dk-*`, `--sk-d-dr`, `--sk-d-cv`; the
 * cover's margin, which collapses out of the hero's box, is `--sk-cv`);
 * the defaults are the reference post's (staging 2026-10-10).
 */
export function HeroSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-[var(--sk-bh-m,594px)] overflow-hidden md:h-[var(--sk-bh-d,645px)] mb-[calc(var(--sk-cv,0)*48px)] sm:mb-[calc(var(--sk-cv,0)*80px)]"
      {...skeletonId("blog-hero")}
    >
      <div className="border-b-2 border-amber-500/40" style={{ display: "var(--sk-d-dr,none)" }}>
        <div className="max-w-[1100px] mx-auto px-6 py-3 flex items-center justify-center gap-2">
          <Bone className="h-5 w-14 rounded-full" />
          <Bone className="h-4 w-80 max-w-full rounded-full" />
        </div>
      </div>
      <div className={HEADER}>
        <Bone className="mb-7 h-4 w-32 rounded-full" />
        <div className="mb-6 flex gap-2.5">
          <Bone className="h-7 w-24 rounded-full" />
          <Bone className="h-7 w-28 rounded-full" />
        </div>
        <div className="mb-7 max-w-[20ch]" style={{ fontSize: "clamp(40px, 6vw, 72px)" }}>
          <LineBones rows={6} boxClass="h-[calc(var(--sk-tt-m,3)*1.02em)] md:h-[calc(var(--sk-tt-d,2)*1.02em)]" rowClass="h-[1.02em]" boneClass="h-[0.84em] rounded-xl" />
        </div>
        <div className="mb-12 max-w-[60ch]">
          <LineBones rows={8} boxClass="h-[calc(var(--sk-dk-m,4)*30px)] md:h-[calc(var(--sk-dk-d,2)*33px)]" rowClass="h-[30px] md:h-[33px]" boneClass="h-5 rounded-full" />
        </div>
        <div className="flex items-center gap-4 py-5 border-y border-dld-rule/[0.12]">
          <Bone className="h-12 w-12 rounded-full" />
          <div className="flex-1 space-y-2">
            <TextBone text="dLogos Team" />
            <Bone className="h-3 w-40 rounded-full" />
          </div>
        </div>
      </div>
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8" style={{ display: "var(--sk-d-cv,none)" }}>
        <Bone className="aspect-[2.5/1] min-h-[300px] w-full rounded-3xl" />
      </div>
    </div>
  );
}

/** The ToC (from the stored HTML, in the server render), the article, the CTA and the author. */
export async function BodyRegion({ params }: { params: Params }) {
  const p = await post(params);
  if (!p) return null;
  const toc = p.content_html ? extractToc(demoteH1s(p.content_html)) : [];
  return (
    <div className={BODY_GRID} {...skeletonTarget("blog-body")}>
      {toc.length >= 3 && <BlogToc items={toc} />}
      {/* `md:col-start-2`: without a ToC (under 3 headings) the body stays in the text column. */}
      <div id="blog-article-body" className="max-w-[680px] md:col-start-2">
        {p.content_html ? <BlogPostContent html={p.content_html} /> : <p className="font-author text-dld-textMute italic">This post has no content yet.</p>}
        <CtaCard />
        <AuthorBio authorName={p.author_name} />
      </div>
    </div>
  );
}

export function BodySkeleton() {
  const widths = ["w-full", "w-11/12", "w-full", "w-10/12", "w-full", "w-3/4"];
  return (
    <div className={BODY_GRID} aria-hidden="true" {...skeletonId("blog-body")}>
      <div className="hidden space-y-3 md:[display:var(--sk-d-toc,block)]">
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="h-3.5 w-40 rounded-full" />
        ))}
      </div>
      {/* The post's text column from the skeleton fit (`--sk-bb-*`); the default is the reference post's (staging, 2026-10-10).
          60 blocks of bones fill about 14,600 px at 390 (the longest post today: about 11,400). */}
      <div className="max-w-[680px] md:col-start-2 space-y-10 h-[var(--sk-bb-m,10292px)] overflow-hidden md:h-[var(--sk-bb-d,7935px)]">
        {Array.from({ length: 60 }, (_, block) => block).map((block) => (
          <div key={block} className="space-y-3">
            <Bone className="mb-5 h-7 w-2/3 rounded-lg" />
            {widths.map((w, i) => (
              <Bone key={i} className={`h-4 ${w} rounded-full`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
