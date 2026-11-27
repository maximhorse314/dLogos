import { z } from "zod";
import { guardRequest, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { SEO_FOUNDATION_LASTMOD } from "@/lib/seo";

const NoQuery = z.object({});
/** For crawlers: no CORS, no origin or bot check, the crawler budget. */
const CONFIG: RouteGuardConfig<typeof NoQuery> = { schema: NoQuery, methods: ["GET", "HEAD"], cors: false, origin: false, bots: false, limit: { key: "/api/sitemap-static.xml", max: 120 } };
const baseUrl = () => process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
const XML = { "Content-Type": "text/xml", "Cache-Control": "public, s-maxage=1200, stale-while-revalidate=600" };

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

const PAGES = [
  { url: "/", priority: 1.0, changefreq: "daily" },
  { url: "/explore", priority: 0.9, changefreq: "daily" },
  { url: "/nominations", priority: 0.9, changefreq: "daily" },
  { url: "/podcasts", priority: 0.9, changefreq: "daily" },
  { url: "/speakers", priority: 0.9, changefreq: "daily" },
  { url: "/blog", priority: 0.8, changefreq: "weekly" },
  { url: "/faq", priority: 0.7, changefreq: "monthly" },
  { url: "/for-hosts", priority: 0.7, changefreq: "monthly" },
  { url: "/for-guests", priority: 0.7, changefreq: "monthly" },
  { url: "/sponsors", priority: 0.7, changefreq: "monthly" },
  { url: "/for-beneficiaries", priority: 0.7, changefreq: "monthly" },
  { url: "/about-us", priority: 0.6, changefreq: "monthly" },
  { url: "/learn/audience-driven-podcasting", priority: 0.7, changefreq: "monthly" },
  { url: "/learn/how-to-nominate-podcast-guests", priority: 0.7, changefreq: "monthly" },
];

/** GET /sitemap-static.xml: the static pages. */
export async function GET(request: Request) {
  try {
    const { headers } = await guardRequest(request, CONFIG);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${PAGES.map(
      (page) => `
  <url>
    <loc>${baseUrl()}${page.url}</loc>
    <lastmod>${SEO_FOUNDATION_LASTMOD}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`,
    ).join("")}
</urlset>`;
    return new Response(xml, { headers: { ...Object.fromEntries(headers), ...XML } });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
