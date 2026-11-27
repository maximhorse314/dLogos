import { ArrowUpRight, Link2 } from "lucide-react";
import { getAuthor } from "@/lib/blog/authors";
import { GoldRingAvatar } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { share, type ShareSpec } from "@/app/_shared/primitives/delegated";
import { Bone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { BlogPostCard } from "../../_components/BlogPostCard";
import { loadRelated } from "../_lib/loaders";
import { demoteH1s } from "../_lib/content";

/** Server copies of `pages/blog/[slug].tsx`'s parts, same markup and classes. */

const shareButtonClass =
  "w-9 h-9 grid place-items-center rounded-full border border-dld-rule/[0.18] text-dld-textSoft hover:text-dld-violet hover:border-dld-violet hover:bg-dld-violet/[0.08] transition-all";

/** X, LinkedIn and Copy link — `data-share` controls for the page's `ActionHost`. */
export function ShareButtons({ spec }: { spec: ShareSpec }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Share on X" className={shareButtonClass} {...share("x", spec)}>
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </button>
      <button type="button" aria-label="Share on LinkedIn" className={shareButtonClass} {...share("linkedin", spec)}>
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      </button>
      <button type="button" aria-label="Copy link" className={shareButtonClass} {...share("copy_link", spec)}>
        <Link2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/** The stored body, h1s demoted (the hero owns the page's one <h1>). Styled by `styles/blog-prose.css`. */
export function BlogPostContent({ html }: { html: string }) {
  return <div className="blog-prose" dangerouslySetInnerHTML={{ __html: demoteH1s(html) }} />;
}

export function CtaCard() {
  return (
    <div
      className="relative my-20 px-8 sm:px-10 py-12 sm:py-14 rounded-3xl text-center overflow-hidden"
      style={{ background: "linear-gradient(180deg, rgb(var(--dld-text)) 0%, rgb(var(--dld-text)) 100%)" }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: "radial-gradient(circle at 50% 0%, rgb(var(--dld-violet) / 0.25) 0%, transparent 60%)" }}
      />
      <h3 className="relative font-author text-[28px] sm:text-[32px] font-semibold tracking-[-0.02em] text-dld-surface mb-3">
        Vote on a podcast you love.
      </h3>
      <p className="relative font-author text-[16px] text-dld-surface/70 max-w-[50ch] mx-auto mb-7">
        Find the show, nominate the guest, ask the question that&apos;s been sitting in your head. Add yours to the demand
        signal.
      </p>
      <SiteLink
        href="/podcasts"
        className="relative inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-[15px] font-sans font-semibold bg-dld-violet text-white shadow-[0_8px_24px_rgb(var(--dld-violet)/0.4)] hover:-translate-y-0.5 transition-transform"
      >
        Open the app
        <ArrowUpRight className="w-4 h-4" />
      </SiteLink>
    </div>
  );
}

export function AuthorBio({ authorName }: { authorName: string }) {
  return (
    <div className="flex items-start gap-5 p-8 rounded-2xl bg-dld-surfaceDeep mt-14">
      <GoldRingAvatar name={authorName} imageUrl={getAuthor(authorName).imageUrl} size="md" />
      <div className="flex-1 font-sans">
        <div className="text-[16px] font-bold text-dld-text">{authorName}</div>
        <div className="text-[13px] text-dld-textMute mb-3">Contributor, dLogos</div>
        <p className="text-[14px] text-dld-textSoft leading-relaxed">
          Writing about how structured audience demand reshapes podcasting, media, and discourse — one nominated
          conversation at a time.
        </p>
      </div>
    </div>
  );
}

/** "Keep reading" while it streams: the same section, its heading and up to three cards (16:10 art +
 *  lines). Its height, whether it shows and its card count come from the post's skeleton fit
 *  (`--sk-kr-*`, `--sk-d-kr`, `--sk-d-k2` / `--sk-d-k3`); the defaults are the reference post's three
 *  cards (staging 2026-10-10). */
export function RelatedPostsSkeleton() {
  const display = ["block", "var(--sk-d-k2,block)", "var(--sk-d-k3,block)"];
  return (
    <section
      className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 border-t border-dld-rule/[0.12] h-[var(--sk-kr-m,1486px)] overflow-hidden md:h-[var(--sk-kr-d,670px)]"
      style={{ display: "var(--sk-d-kr,block)" }}
      aria-hidden="true"
      {...skeletonId("blog-related")}
    >
      <Bone className="mb-5 h-3 w-28 rounded-full" />
      <Bone className="mb-10 h-9 w-72 max-w-full rounded-lg" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
        {display.map((d, i) => (
          <div key={i} className="space-y-3" style={{ display: d }}>
            <Bone className="aspect-[16/10] w-full rounded-xl" />
            <Bone className="h-3 w-24 rounded-full" />
            <Bone className="h-6 w-11/12 rounded-lg" />
            <Bone className="h-4 w-4/5 rounded-full" />
            <Bone className="h-4 w-3/5 rounded-full" />
            <div className="flex items-center gap-3 pt-2">
              <Bone className="h-8 w-8 rounded-full" />
              <Bone className="h-3 w-40 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** "Keep reading": its own read by the slug (`loadRelated`), beside the gate, streamed below the article. */
export async function RelatedPosts({ slug }: { slug: string }) {
  const relatedPosts = await loadRelated(slug);
  if (relatedPosts.length === 0) return null;
  return (
    <section className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 border-t border-dld-rule/[0.12]" {...skeletonTarget("blog-related")}>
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
  );
}
