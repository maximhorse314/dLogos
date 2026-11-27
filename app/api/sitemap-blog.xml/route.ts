import { z } from "zod";
import { guardRequest } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listSitemapPosts } from "@/services/blog";

/**
 * GET /api/sitemap-blog.xml (served as /sitemap-blog.xml through the next.config.js rewrite): every
 * published post, for crawlers, so no origin or bot checks. A failed read answers an empty urlset
 * (reported by `callService`), never a 500 a crawler would cache as an error.
 */

const CONFIG = { schema: z.object({}).passthrough(), methods: ["GET", "HEAD"], cors: false as const, origin: false, bots: false };
const BASE = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";

export async function GET(request: Request) {
  let posts: Awaited<ReturnType<typeof listSitemapPosts>> = [];
  try {
    await guardRequest(request, CONFIG);
    posts = (await callService(listSitemapPosts, undefined)).data;
  } catch {
    // Reported by callService; the urlset below is empty.
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${posts
  .map(
    (p) => `  <url>
    <loc>${BASE}/blog/${encodeURIComponent(p.slug)}</loc>
    <lastmod>${p.updatedAt || p.publishedAt || new Date().toISOString()}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`,
  )
  .join("\n")}
</urlset>`;
  return new Response(xml, { status: 200, headers: { "Content-Type": "text/xml", "Cache-Control": "public, s-maxage=1200, stale-while-revalidate=600" } });
}

export const HEAD = GET;
