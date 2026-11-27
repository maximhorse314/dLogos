import { NextApiRequest, NextApiResponse } from "next";
import { SEO_FOUNDATION_LASTMOD } from "@/lib/seo";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
  
  const staticPages = [
    { url: "/", priority: 1.0, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/explore", priority: 0.9, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/podcasts", priority: 0.9, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/speakers", priority: 0.9, changefreq: "daily", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/blog", priority: 0.8, changefreq: "weekly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/faq", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/podcasters", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/for-guests", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/sponsors", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/for-beneficiaries", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/about-us", priority: 0.6, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/learn/audience-driven-podcasting", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
    { url: "/learn/how-to-nominate-podcast-guests", priority: 0.7, changefreq: "monthly", lastmod: SEO_FOUNDATION_LASTMOD },
  ];

  // Generate static sitemap XML
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${staticPages.map(page => `
  <url>
    <loc>${baseUrl}${page.url}</loc>
    <lastmod>${page.lastmod}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`).join("")}
</urlset>`;

  // Set appropriate headers
  res.setHeader("Content-Type", "text/xml");
  res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=600");
  
  return res.status(200).send(sitemap);
}
