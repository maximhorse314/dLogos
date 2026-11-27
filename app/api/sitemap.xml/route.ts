import { z } from "zod";
import { guardRequest, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";

const NoQuery = z.object({});
/** For crawlers: no CORS, no origin or bot check, the crawler budget. */
const CONFIG: RouteGuardConfig<typeof NoQuery> = { schema: NoQuery, methods: ["GET", "HEAD"], cors: false, origin: false, bots: false, limit: { key: "/api/sitemap.xml", max: 120 } };
const baseUrl = () => process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
const XML = { "Content-Type": "text/xml", "Cache-Control": "public, s-maxage=1200, stale-while-revalidate=600" };

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

const SITEMAPS = ["static", "podcasts", "speakers", "guests", "blog", "episodes"];

/** GET /sitemap.xml (rewritten from /api/sitemap.xml): the sitemap index. */
export async function GET(request: Request) {
  try {
    const { headers } = await guardRequest(request, CONFIG);
    const lastmod = new Date().toISOString();
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${SITEMAPS.map(
      (name) => `
  <sitemap>
    <loc>${baseUrl()}/sitemap-${name}.xml</loc>
    <lastmod>${lastmod}</lastmod>
  </sitemap>`,
    ).join("")}
</sitemapindex>`;
    return new Response(xml, { headers: { ...Object.fromEntries(headers), ...XML } });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
