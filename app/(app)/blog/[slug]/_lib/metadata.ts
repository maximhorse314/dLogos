import type { Metadata } from "next";
import type { BlogPost } from "@/interfaces/blog";
import { SITE_URL } from "@/lib/seo";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import { stripTitleEmphasis } from "@/utils/blogTitle";
import { buildBlogPostingJsonLd, buildBreadcrumbJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/app/_shared/lib/metadata";

/**
 * The post's `<head>` and JSON-LD at parity with `pages/blog/[slug].tsx`'s
 * `SEOHead` + `JsonLdScript`: title `<meta title or plain title> | dLogos Blog`,
 * description `meta_description › description › "Read …"`, canonical and
 * og:url the real post URL, og:image the cover (else the site card),
 * og:type `article`.
 *
 * A draft stays `noindex, nofollow` explicitly, so it survives the cutover's
 * robots flip in `pageMetadata` (every App Router page is noindex until then).
 */
export function postMetadata(post: BlogPost): Metadata {
  const plainTitle = stripTitleEmphasis(post.title);
  const url = `${SITE_URL}/blog/${post.slug}`;
  const base = pageMetadata({
    title: `${post.meta_title || plainTitle} | dLogos Blog`,
    description: post.meta_description || post.description || `Read "${plainTitle}" on the dLogos blog.`,
    url,
    canonical: url,
    image: unwrapProxiedImage(post.cover_image_url ?? "") || undefined,
  });
  return {
    ...base,
    openGraph: { ...base.openGraph, type: "article" },
    ...(post.status === "draft" ? { robots: { index: false, follow: false } } : {}),
  };
}

/**
 * The head when the gate could not be read (a database blip, never a miss): what the URL alone says
 * (a title from the slug, the canonical path), indexable as usual. Never `noindex` (a blip must not
 * drop the post from the index) and never a throw (a streamed head that throws ends in `error.tsx`).
 * The URL's page is not saved meanwhile (docs/playbooks/caching.md §1), so the next visit reads again.
 */
export function unavailableMetadata(slug: string): Metadata {
  const words = slug.replace(/[-_]+/g, " ").trim();
  const title = words ? words.charAt(0).toUpperCase() + words.slice(1) : "Post";
  const url = `${SITE_URL}/blog/${encodeURIComponent(slug)}`;
  return pageMetadata({ title: `${title} | dLogos Blog`, url, canonical: url });
}

/** `BlogPosting` + breadcrumbs, for published posts only (drafts emit none, as on Pages). */
export function postJsonLd(post: BlogPost): object | null {
  if (post.status === "draft") return null;
  const plainTitle = stripTitleEmphasis(post.title);
  return mergeJsonLdGraphs(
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
  );
}
