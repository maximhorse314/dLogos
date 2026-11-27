import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const supabase = createBackendSupabaseClient();
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
    
    // Supabase caps a request at 1,000 rows anyway; the sitemap deliberately lists the top 1,000
    // shows by Spotify rank. Which pages Google should index is an open SEO decision
    // (docs/tech-debt.md, "the sitemaps list almost nothing"). Don't page through all rows: millions of thin pages,
    // beyond the 50,000-URL-per-file sitemap limit.
    //
    // Ranked shows only: an unranked show has no place in a top-by-rank list, and almost every
    // show is unranked (staging: 20 of 2.83 M), so with them in, the `id` tie-break below sorted
    // every row (38 s, a 500). Filtered, `idx_podcasts_spotify_rank` serves it (< 1 ms).
    const { data: podcasts, error } = await supabase
      .from("podcasts")
      .select("slug, updated_at")
      .not("spotify_rank", "is", null)
      .order("spotify_rank", { ascending: true })
      // `spotify_rank` is not unique: ties come back in any order without a unique key, and the
      // cutoff could then pick a different 1,000 on each request.
      .order("id", { ascending: true })
      .limit(1000);

    if (error) {
      throw error;
    }

    // Generate sitemap XML
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <!-- Podcast listing page -->
  <url>
    <loc>${baseUrl}/podcasts</loc>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  ${podcasts?.map(podcast => `
  <url>
    <loc>${baseUrl}/podcasts/${podcast.slug}</loc>
    <lastmod>${podcast.updated_at ? new Date(podcast.updated_at).toISOString() : new Date().toISOString()}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>`).join("")}
</urlset>`;

    // Set appropriate headers
    res.setHeader("Content-Type", "text/xml");
    res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=600");
    
    return res.status(200).send(sitemap);
  } catch (error) {
    console.error("Error generating podcast sitemap:", error);
    return res.status(500).json({ error: "Failed to generate sitemap" });
  }
}
