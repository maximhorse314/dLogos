import Link from "next/link";
import Image from "next/image";
import type { BlogPost } from "@/interfaces/blog";
import { GoldRingAvatar } from "@/components/v3";
import { stripTitleEmphasis } from "@/utils/blogTitle";
import { getAuthor } from "@/lib/blog/authors";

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

interface BlogPostCardProps {
  post: BlogPost;
  index?: number;
}

export default function BlogPostCard({ post, index = 0 }: BlogPostCardProps) {
  const displayDate = post.published_at || post.created_at;
  const fallbackGradient = FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length];
  const plainTitle = stripTitleEmphasis(post.title);

  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group block h-full text-dld-text no-underline"
    >
      <article className="h-full flex flex-col transition-transform duration-300 group-hover:-translate-y-1">
        {/* Thumbnail */}
        <div
          className="relative w-full aspect-[16/10] rounded-xl overflow-hidden bg-dld-surfaceDeep"
          style={post.cover_image_url ? undefined : { background: fallbackGradient }}
        >
          {post.cover_image_url ? (
            <Image
              src={post.cover_image_url}
              alt={plainTitle}
              fill
              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              unoptimized
              sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 70% 30%, rgba(255,255,255,0.15), transparent 60%)",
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
            <p className="text-sm text-dld-textSoft leading-relaxed line-clamp-2 mb-4 font-author">
              {post.description}
            </p>
          )}

          {/* Author + date */}
          <div className="mt-auto flex items-center gap-3 text-[13px] font-sans">
            <GoldRingAvatar
              name={post.author_name}
              imageUrl={getAuthor(post.author_name).imageUrl}
              size="sm"
            />
            <span className="font-medium text-dld-text">{post.author_name}</span>
            <span className="text-dld-textMute">·</span>
            <time dateTime={displayDate} className="text-dld-textMute">
              {formatDate(displayDate)}
            </time>
          </div>
        </div>
      </article>
    </Link>
  );
}
