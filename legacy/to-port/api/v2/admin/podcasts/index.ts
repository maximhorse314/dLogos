import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { transformDbToPodcast, isDLogosEmail } from "@/utils/utils";
import { SECTION_IDS } from "@/interfaces/podcast";
import { CreatePodcastSchema } from "@/schemas/podcast";
import { withApiSecurity } from "@/utils/apiSecurity";
import { getElasticsearchClient } from "@/services/elasticsearchClient";
import { indexPodcast, isElasticsearchAvailable } from "@/services/elasticsearchService";
import { runInBackground } from "@/admin-legacy/services/opsRunner/runInBackground";
import { imageUrlOr } from "@/lib/images/renderable";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

/**
 * POST / PATCH /api/v2/admin/podcasts: /admin's podcast writes, moved as they were from the old
 * `/api/v2/podcasts` handler (`legacy/app-router/api/v2/podcasts/handler.ts`), whose path is now
 * the public GET-only typeahead (`app/api/v2/podcasts/route.ts`).
 *
 * - POST creates a podcast (the Add New Podcast modal). Admins only: the old route had no gate.
 * - PATCH `?id=` updates its fields or `page_config` (the pledge and boost toggles, Edit page
 *   layout, the old seeding modal's apply). Admins only, as before.
 */

const UpdatePodcastSchema = z.object({
  name: z.string().min(1).max(300).optional(),
  description: z.string().max(5000).optional().nullable(),
  image_url: z.string().url().max(2000).optional().nullable(),
  seo_image_url: z.string().url().max(2000).optional().nullable(),
  website_url: z.string().url().max(2000).optional().nullable(),
  feed_url: z.string().url().max(2000).optional().nullable(),
  categories: z.array(z.string().max(100)).optional(),
  featured_index: z.number().int().min(0).optional(),
  total_episodes_count: z.number().int().min(0).optional(),
  // No host fields: hosts are podcast_hosts rows (admin Manage → "Podcast Hosts"), and
  // podcasts.host is derived from them by a DB trigger.
  hero_title: z.string().max(300).optional().nullable(),
  hero_description: z.string().max(2000).optional().nullable(),
  social_links: z
    .array(z.object({
      name: z.string().max(100),
      url: z.string().max(2000).transform((val) => {
        if (!val) return val;
        // Auto-prepend https:// if no protocol present
        if (!/^https?:\/\//i.test(val)) return `https://${val}`;
        return val;
      }).pipe(z.string().url().max(2000)),
      // Pass-through fields the inline "Edit Social Links" modal sends
      // (EditSocialLinksModal.tsx) and the seeding pipeline already preserves
      // (schemas/seeding/podcastHostSocials.ts). They MUST round-trip on save —
      // dropping them here silently loses a picked platform icon or an
      // uploaded custom icon on the very save that set it. No length cap on
      // custom_icon_url: it can be a base64 data URL for an uploaded image.
      platform: z.string().optional(),
      custom_icon_url: z.string().optional(),
    }))
    .optional()
    .nullable(),
  page_config: z.object({
    hero: z.object({
      show_stats: z.boolean().optional(),
      show_top_nominees: z.boolean().optional(),
      show_activity_feed: z.boolean().optional(),
    }).passthrough().optional(),
    sections: z.array(z.object({
      id: z.enum(SECTION_IDS),
      visible: z.boolean(),
      order: z.number().int().min(1),
    })).optional(),
    featured_episode_guids: z.array(z.string()).optional(),
    featured_episode_snapshot: z.object({
      guid: z.string(),
      title: z.string(),
      description: z.string().optional(),
      date_published: z.string().optional(),
      duration: z.number().optional(),
      audio_url: z.string().optional(),
      episode_url: z.string().optional(),
      image_url: z.string().optional(),
    }).optional(),
    page_variant: z.string().nullable().optional(),
    spotlight_data: z.object({
      insights: z.array(z.object({ text: z.string(), tags: z.array(z.string()) })),
      unansweredQuestions: z.array(z.object({ text: z.string() })),
    }).optional(),
    similar_pods: z.array(z.object({
      slug: z.string(),
      name: z.string(),
      description: z.string().nullable().optional().default(""),
      image_url: z.string().nullable().optional().default(""),
      host: z.string().nullable().optional().default(""),
    })).optional(),
    pledge_enabled: z.boolean().optional(),
    pledge_amounts: z.array(z.number().int().min(100)).optional(),
    pledge_description: z.string().max(500).optional().nullable(),
    boost_enabled: z.boolean().optional(),
  }).optional().nullable(),
}).refine(data => Object.keys(data).length > 0, { message: "No fields to update" });

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "PATCH") return handleUpdatePodcast(req, res);
  // `requireAdmin` answers 401 / 403 / 405 itself (and OPTIONS through withApiSecurity).
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST", "OPTIONS"] });
  if (!gate) return;
  return handleCreatePodcast(req, res);
}

/** This deployment's base URL: `NEXT_PUBLIC_BASE_URL`, else the request's origin, else production. */
function appBaseUrl(req: NextApiRequest): string {
  const configured = process.env.NEXT_PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const forwarded = req.headers["x-forwarded-host"];
  const host = (Array.isArray(forwarded) ? forwarded[0] : forwarded) ?? req.headers.host;
  if (!host) return "https://dlogos.xyz";
  const proto = req.headers["x-forwarded-proto"] ?? (host.startsWith("localhost") ? "http" : "https");
  return `${Array.isArray(proto) ? proto[0] : proto}://${host}`;
}

async function handleCreatePodcast(req: NextApiRequest, res: NextApiResponse) {
  try {
    // Map rss_url to feed_url — the admin AddPodcastModal sends "rss_url",
    // but the schema expects "feed_url" (the DB column name). Normalize here
    // so the admin form works without a schema change.
    if (req.body && typeof req.body === "object" && "rss_url" in req.body && !("feed_url" in req.body)) {
      req.body.feed_url = req.body.rss_url;
    }

    // Validate request body using Zod schema
    const validationResult = CreatePodcastSchema.safeParse(req.body);

    if (!validationResult.success) {
      const errorMessage = validationResult.error.issues
        .map(issue => `${issue.path.join(".")}: ${issue.message}`)
        .join(", ");
      return res.status(400).json(errorResponse(`Invalid input: ${errorMessage}`));
    }

    const {
      name,
      description,
      image_url,
      itunes_id,
      feed_url,
      website_url,
      total_episodes_count,
      author_name,
      author_email,
      categories
    } = validationResult.data;

    // Initialize Supabase client
    const supabase = createBackendSupabaseClient();

    // Prepare author object
    const author = (author_name || author_email) ? {
      name: author_name || null,
      email: author_email || null
    } : null;

    // Insert podcast into database
    const { data: podcast, error } = await supabase
      .from("podcasts")
      .insert([{
        name,
        description,
        image_url,
        itunes_id: itunes_id || null,
        feed_url: feed_url || null,
        // Snapshot the RSS feed provided at import time. feed_url can later be
        // rewritten to a redirected/canonical URL by enrichment, so we preserve
        // the originally-supplied feed here. Both start equal when an admin
        // imports a podcast with a feed.
        original_feed_url: feed_url || null,
        website_url: website_url || null,
        total_episodes_count,
        author,
        categories,
        featured_index: 0,
        source: "manual"
      }])
      .select()
      .single();

    if (error) {
      console.error("Error creating podcast:", error);

      // Handle specific constraint violations
      if (error.code === "23505") { // unique_violation
        if (error.details?.includes("itunes_id")) {
          return res.status(400).json(errorResponse("A podcast with this iTunes ID already exists"));
        }
        if (error.details?.includes("slug")) {
          return res.status(400).json(errorResponse("A podcast with this slug already exists"));
        }
      }

      return res.status(500).json(errorResponse("Failed to create podcast"));
    }

    // Index the podcast in Elasticsearch.  Await it so we know whether it
    // succeeded — a silent ES indexing failure is the #1 reason a newly created
    // podcast doesn't appear in search.
    let esIndexed = false;
    const es = await getElasticsearchClient();
    if (isElasticsearchAvailable(es)) {
      try {
        const esResult = await indexPodcast(es, {
          id: podcast.id,
          name: podcast.name,
          slug: podcast.slug,
          description: podcast.description,
          categories: podcast.categories || [],
          image_url: podcast.image_url,
          total_episodes_count: podcast.total_episodes_count || 0,
          pi_popularity_score: 0,
          itunes_id: podcast.itunes_id,
          website_url: podcast.website_url,
          author: podcast.author
        });
        esIndexed = esResult.success;
        if (!esIndexed) {
          console.error("Failed to index podcast in Elasticsearch:", esResult.error);
        }
      } catch (error) {
        console.error("Failed to index podcast in Elasticsearch:", error);
      }
    }

    // The podcast page URL for the admin toast, on the environment the admin is using (testnet, a
    // preview): the base URL env, else this request's own origin. Never NEXT_PUBLIC_SITE_URL,
    // which is the canonical production domain for SEO.
    const podcastUrl = `${appBaseUrl(req)}/podcasts/${podcast.slug}`;

    return res.status(201).json(successResponse({
      id: podcast.id,
      name: podcast.name,
      slug: podcast.slug,
      description: podcast.description,
      image_url: imageUrlOr(podcast.image_url),
      total_episodes_count: podcast.total_episodes_count,
      itunes_id: podcast.itunes_id,
      website_url: podcast.website_url,
      author: podcast.author,
      source: podcast.source,
      created_at: podcast.created_at,
      updated_at: podcast.updated_at,
      podcast_url: podcastUrl,
      es_indexed: esIndexed,
    }));

  } catch (error) {
    console.error("Error in handleCreatePodcast:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}

async function handleUpdatePodcast(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PATCH", "OPTIONS"],
    requireAuth: true,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const user = await getBackendSupabaseUser(req);
  if (!user?.email || !isDLogosEmail(user.email)) {
    return res.status(403).json(errorResponse("Admin access required"));
  }

  const idResult = z.string().uuid("Invalid podcast ID").safeParse(req.query.id);
  if (!idResult.success) {
    return res.status(400).json(errorResponse(`Invalid parameters: ${idResult.error.message}`));
  }

  const bodyResult = UpdatePodcastSchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
  }

  const supabase = createBackendSupabaseClient(req);

  try {
    const { data, error } = await supabase
      .from("podcasts")
      .update(bodyResult.data)
      .eq("id", idResult.data)
      .select()
      .single();

    if (error) {
      console.error("Error updating podcast:", error);
      return res.status(500).json(errorResponse("podcast_update_failed", "Couldn't save the podcast — please try again."));
    }

    // Reindex in Elasticsearch when searchable fields change (non-blocking)
    const patchedKeys = Object.keys(bodyResult.data);
    const esFields = ["name", "description", "categories", "image_url", "website_url", "total_episodes_count"];
    const esNeedsReindex = patchedKeys.some((k) => esFields.includes(k));
    const es = await getElasticsearchClient();
    if (esNeedsReindex && isElasticsearchAvailable(es)) {
      runInBackground(indexPodcast(es, {
        id: data.id,
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        categories: data.categories ?? [],
        image_url: data.image_url ?? null,
        total_episodes_count: data.total_episodes_count ?? 0,
        pi_popularity_score: data.pi_popularity_score ?? 0,
        itunes_id: data.itunes_id ?? undefined,
        website_url: data.website_url ?? undefined,
        author: data.author ?? null,
      }).catch((err) => {
        console.error("Failed to reindex podcast in Elasticsearch after PATCH:", err);
      }));
    }

    // No share-image sweep: a card's storage key carries a revision of the name and artwork it
    // states, so the next request draws a fresh one under a new key (services/shareCards).
    return res.status(200).json(successResponse(transformDbToPodcast(data)));
  } catch (error) {
    console.error("Podcast PATCH error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
