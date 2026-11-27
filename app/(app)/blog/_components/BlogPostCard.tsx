import Image from "next/image";
import type { BlogPost } from "@/interfaces/blog";
import { stripTitleEmphasis } from "@/utils/blogTitle";
import { getAuthor } from "@/lib/blog/authors";
import { renderableImage } from "@/lib/images/renderable";
import { GoldRingAvatar } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/** What a card renders — the index's summaries and the post page's related posts both fit. */
export type BlogCardPost = Pick<
  BlogPost,
  "id" | "slug" | "title" | "description" | "cover_image_url" | "author_name" | "published_at" | "created_at"
> & { category?: { name: string } | null };

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const FALLBACK_GRADIENTS = [
  "linear-gradient(135deg, rgb(var(--dld-royal-purple)) 0%, rgb(var(--dld-violet)) 100%)",
  "linear-gradient(135deg, rgb(var(--dld-deep-purple)) 0%, rgb(var(--dld-royal-purple)) 100%)",
  "linear-gradient(135deg, rgb(var(--dld-gold-1)) 0%, rgb(var(--dld-gold-3)) 100%)",
];

/** Server copy of `components/blog/BlogPostCard.tsx` (same markup and classes). */
export function BlogPostCard({ post, index = 0 }: { post: BlogCardPost; index?: number }) {
  const displayDate = post.published_at || post.created_at;
  const fallbackGradient = FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length];
  const plainTitle = stripTitleEmphasis(post.title);
  const cover = renderableImage(post.cover_image_url, "show");

  return (
    <SiteLink href={`/blog/${post.slug}`} className="group block h-full text-dld-text no-underline">
      <article className="h-full flex flex-col transition-transform duration-300 group-hover:-translate-y-1">
        {/* Thumbnail */}
        <div
          className="relative w-full aspect-[16/10] rounded-xl overflow-hidden bg-dld-surfaceDeep"
          style={cover ? undefined : { background: fallbackGradient }}
        >
          {cover ? (
            <Image
              src={cover}
              alt={plainTitle}
              fill
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background: "radial-gradient(circle at 70% 30%, rgba(255,255,255,0.15), transparent 60%)",
              }}
            />
          )}
        </div>

        <div className="flex flex-col flex-1 pt-5">
          {/* Category eyebrow */}
          {post.category && (
            <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-dld-violet mb-2 font-sans">
              {post.category.name}
            </span>
          )}

          {/* Title — serif */}
          <h3 className="font-author text-[22px] font-semibold text-dld-text leading-[1.2] tracking-[-0.015em] mb-2 group-hover:text-dld-violet transition-colors line-clamp-2">
            {plainTitle}
          </h3>

          {/* Description */}
          {post.description && (
            <p className="text-sm text-dld-textSoft leading-relaxed line-clamp-2 mb-4 font-author">{post.description}</p>
          )}

          {/* Author + date */}
          <div className="mt-auto flex items-center gap-3 text-[13px] font-sans">
            <GoldRingAvatar name={post.author_name} imageUrl={getAuthor(post.author_name).imageUrl} size="sm" />
            <span className="font-medium text-dld-text">{post.author_name}</span>
            <span className="text-dld-textMute">·</span>
            <time dateTime={displayDate} className="text-dld-textMute">
              {formatDate(displayDate)}
            </time>
          </div>
        </div>
      </article>
    </SiteLink>
  );
}

/** The editorial backdrop both blog pages sit on: a radial wash that works in both themes. */
export const EDITORIAL_BACKDROP: React.CSSProperties = {
  backgroundImage:
    "radial-gradient(circle at 10% 0%, rgb(var(--dld-violet) / 0.06) 0%, transparent 35%), radial-gradient(circle at 95% 8%, rgb(var(--dld-gold-2) / 0.05) 0%, transparent 30%)",
  backgroundAttachment: "fixed",
};
