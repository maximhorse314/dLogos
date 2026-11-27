import { z } from "zod";
import { guardRequest, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listSitemapPodcasts } from "@/services/discovery";

const NoQuery = z.object({});
/** For crawlers: no CORS, no origin or bot check, the crawler budget. */
const CONFIG: RouteGuardConfig<typeof NoQuery> = { schema: NoQuery, methods: ["GET", "HEAD"], cors: false, origin: false, bots: false, limit: { key: "/api/sitemap-podcasts.xml", max: 120 } };
const baseUrl = () => process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
const XML = { "Content-Type": "text/xml", "Cache-Control": "public, s-maxage=1200, stale-while-revalidate=600" };

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

/** GET /sitemap-podcasts.xml: the podcast index and the ranked shows (`services/discovery`). */
export async function GET(request: Request) {
  try {
    const { headers } = await guardRequest(request, CONFIG);
    const { data: shows } = await callService(listSitemapPodcasts, undefined);
    const now = new Date().toISOString();
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl()}/podcasts</loc>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>${shows
    .map(
      (show) => `
  <url>
    <loc>${baseUrl()}/podcasts/${show.slug}</loc>
    <lastmod>${show.updatedAt ?? now}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>`,
    )
    .join("")}
</urlset>`;
    return new Response(xml, { headers: { ...Object.fromEntries(headers), ...XML } });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
