// DEPRECATED (architecture v2, 2026-10-12): no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";

const SEED_FIELDS = [
  "categories",
  "description",
  "social_links",
  "similar_pods",
  "spotlight_data",
  "clips",
  "deep_dives",
] as const;

interface SeedStatusResult {
  slug: string;
  podcast_id: string;
  podcast_name: string;
  all_seeded: boolean;
  seeded: string[];
  not_seeded: string[];
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<SeedStatusResult>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const { slug } = req.query;

  if (!slug || typeof slug !== "string") {
    return res.status(400).json(errorResponse("Missing required query parameter: slug"));
  }

  const supabase = createBackendSupabaseClient();

  const { data: podcast, error: podcastError } = await supabase
    .from("podcasts")
    .select("id, name, slug, description, categories, social_links, page_config")
    .eq("slug", slug)
    .single();

  if (podcastError || !podcast) {
    return res.status(404).json(errorResponse("Podcast not found"));
  }

  const { data: embeddedMedia } = await supabase
    .from("podcast_embedded_media")
    .select("asset_type")
    .eq("podcast_id", podcast.id)
    .eq("show_on_podcast", true)
    .in("asset_type", ["media", "link"]);

  const hasClips = (embeddedMedia || []).some((m) => m.asset_type === "media");
  const hasDeepDives = (embeddedMedia || []).some((m) => m.asset_type === "link");

  const pageConfig = podcast.page_config as Record<string, any> | null;

  const fieldChecks: Record<string, boolean> = {
    categories: Array.isArray(podcast.categories) && podcast.categories.length > 0,
    description: typeof podcast.description === "string" && podcast.description.trim().length > 0,
    social_links: Array.isArray(podcast.social_links) && podcast.social_links.length > 0,
    similar_pods:
      Array.isArray(pageConfig?.similar_pods) && pageConfig!.similar_pods.length > 0,
    spotlight_data:
      pageConfig?.spotlight_data != null &&
      ((Array.isArray(pageConfig.spotlight_data.insights) &&
        pageConfig.spotlight_data.insights.length > 0) ||
        (Array.isArray(pageConfig.spotlight_data.unansweredQuestions) &&
          pageConfig.spotlight_data.unansweredQuestions.length > 0)),
    clips: hasClips,
    deep_dives: hasDeepDives,
  };

  const seeded: string[] = [];
  const not_seeded: string[] = [];

  for (const field of SEED_FIELDS) {
    if (fieldChecks[field] ?? false) {
      seeded.push(field);
    } else {
      not_seeded.push(field);
    }
  }

  return res.status(200).json(
    successResponse({
      slug: podcast.slug,
      podcast_id: podcast.id,
      podcast_name: podcast.name,
      all_seeded: not_seeded.length === 0,
      seeded,
      not_seeded,
    })
  );
}
