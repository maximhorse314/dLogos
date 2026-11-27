import { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

type SpeakerCandidate = {
  x_handle: string;
  /** The URL segment: the profile's slug (the canonical profile URL). */
  slug: string;
  updated_at?: string | null;
};

type UserActivityMetric = {
  x_handle: string;
  podcasts_count: number;
  votes_count: number;
};

const METRIC_BATCH_SIZE = 200;

function chunkHandles(handles: string[], size: number): string[][] {
  const chunks: string[][] = [];

  for (let index = 0; index < handles.length; index += size) {
    chunks.push(handles.slice(index, index + size));
  }

  return chunks;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const supabase = createBackendSupabaseClient();
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_BASE_URL ||
      "https://dlogos.xyz";

    // Discovery filter: scraped public figures (profile_type='reserved') are always
    // enumerable; registered KOLs require explicit opt-in (is_public=true) to preserve
    // pre-consolidation sitemap behavior.
    const { data: discoveryProfiles, error: discoveryProfilesError } = await supabase
      .from("profiles")
      .select("slug, username, x_handle, updated_at")
      .or("profile_type.eq.reserved,and(node_type.eq.kol,is_public.eq.true)");

    if (discoveryProfilesError) {
      throw discoveryProfilesError;
    }

    const speakerMap = new Map<string, SpeakerCandidate>();

    for (const profile of discoveryProfiles || []) {
      // Sitemap URLs are /profiles/{slug}, the canonical profile URL (the page
      // redirects a username or handle there). A row with no slug has no page.
      if (!profile.slug) {
        continue;
      }

      const handleKey = (profile.x_handle || profile.username || "").toLowerCase();
      if (!handleKey) {
        continue;
      }

      speakerMap.set(handleKey, {
        x_handle: profile.x_handle || profile.username || "",
        slug: profile.slug,
        updated_at: profile.updated_at,
      });
    }

    const metricMap = new Map<string, UserActivityMetric>();
    const handles = Array.from(speakerMap.values()).map((speaker) => speaker.x_handle);

    for (const handleBatch of chunkHandles(handles, METRIC_BATCH_SIZE)) {
      const { data: metrics, error } = await supabase.rpc("get_user_activity_metrics", {
        p_x_handles: handleBatch,
      });

      if (error) {
        throw error;
      }

      for (const metric of (metrics || []) as UserActivityMetric[]) {
        metricMap.set(metric.x_handle.toLowerCase(), metric);
      }
    }

    const speakersWithDemand = Array.from(speakerMap.values()).filter((speaker) => {
      const metric = metricMap.get(speaker.x_handle.toLowerCase());

      return (metric?.podcasts_count || 0) > 0 || (metric?.votes_count || 0) > 0;
    });

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${speakersWithDemand
    .map((speaker) => {
      const lastmod = speaker.updated_at
        ? `<lastmod>${new Date(speaker.updated_at).toISOString()}</lastmod>`
        : "";

      return `
  <url>
    <loc>${baseUrl}/profiles/${encodeURIComponent(speaker.slug)}</loc>
    ${lastmod}
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>`;
    })
    .join("")}
</urlset>`;

    res.setHeader("Content-Type", "text/xml");
    res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=600");

    return res.status(200).send(sitemap);
  } catch (error) {
    console.error("Error generating speakers sitemap:", error);
    return res.status(500).json({ error: "Failed to generate sitemap" });
  }
}
