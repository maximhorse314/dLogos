import { connection } from "next/server";
import { reportError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { listSitemapEpisodes } from "@/services/episodes";

/**
 * GET /api/sitemap-episodes.xml (`/sitemap-episodes.xml` through the `next.config.js` rewrite): the
 * 1,000 newest episode pages for crawlers (`services/episodes` `listSitemapEpisodes`). Public, no
 * guard steps (crawlers are the caller: no origin, a bot user agent); an hour at the CDN.
 */

const SITE = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";

export async function GET() {
  // Per request, before any try: never prerendered at build as a static reply (API playbook, traps).
  await connection();
  try {
    const { data: rows } = await callService(listSitemapEpisodes, undefined);
    const urls = rows
      .map(
        (e) => `  <url>
    <loc>${SITE}/podcasts/${e.podcastSlug}/episodes/${e.episodeSlug}</loc>
    <lastmod>${new Date(e.updatedAt).toISOString()}</lastmod>
  </url>`,
      )
      .join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
    return new Response(xml, {
      status: 200,
      headers: { "Content-Type": "application/xml", "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=600" },
    });
  } catch (error) {
    reportError(error, { where: "sitemap-episodes.xml" });
    return new Response("", { status: 500 });
  }
}
