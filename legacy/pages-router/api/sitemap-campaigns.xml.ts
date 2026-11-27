import type { NextApiRequest, NextApiResponse } from "next";

/**
 * The retired petition (campaign) sitemap, unserved since 2026-10-13 (`/sitemap-campaigns.xml`
 * answers 404). The petition pages had gone from the live site, so it listed nothing.
 */
export default async function handler(_: NextApiRequest, res: NextApiResponse) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>`;
  res.setHeader("Content-Type", "text/xml");
  res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=600");
  return res.status(200).send(xml);
}
