import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const supabase = createBackendSupabaseClient();
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";

    // Fetch top nominations with podcast info for sitemap
    // Uses the RPC to get nominations with their podcast data
    const { data: nominations, error } = await supabase.rpc(
      "get_podcast_nomination_votes",
      {
        p_group_by_voter: false,
        p_nominations_per_page: 1000,
        p_include_podcast: true,
        p_include_nominee: true,
        p_include_votes: false,
      }
    );

    if (error) {
      throw error;
    }

    // Only emit CANONICAL guest URLs. The guest route is canonical on the
    // nominee's profile slug; the legacy handle-based segment
    // (/guests/<x_handle>) 308-redirects to the slug URL, so including it put
    // redirecting (non-indexable) URLs in the sitemap (GRO-876). Require a
    // profile slug and drop any nomination without one, rather than falling
    // back to the redirecting handle. Profile slugs are populated for every
    // nominee (incl. X-less) post-consolidation, so this excludes ~nothing.
    const validNominations = nominations?.filter(
      (nom: any) => nom.podcast?.slug && nom.nominee?.slug
    ) || [];

    // Generate sitemap XML
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${validNominations.map((nom: any) => `
  <url>
    <loc>${baseUrl}/podcasts/${nom.podcast.slug}/guests/${nom.nominee.slug}</loc>
    <changefreq>daily</changefreq>
    <priority>0.7</priority>
  </url>`).join("")}
</urlset>`;

    // Set appropriate headers
    res.setHeader("Content-Type", "text/xml");
    res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=600");

    return res.status(200).send(sitemap);
  } catch (error) {
    console.error("Error generating guests sitemap:", error);
    return res.status(500).json({ error: "Failed to generate sitemap" });
  }
}
