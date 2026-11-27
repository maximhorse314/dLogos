import type { NextApiRequest, NextApiResponse } from "next";
import { errorResponse, successResponse } from "@/utils/apiHelpers";

/**
 * Same-origin proxy for the Host Studio v4 sales-motion tailoring
 * (`/prototypes/host-studio-4?slug=…`). One GET returns everything the
 * prototype needs about a REAL prod podcast: the podcast record, its
 * nominations, and its episode feed.
 *
 * Why a proxy at all: the browser cannot read prod's episodes-rss
 * cross-origin (no CORS headers, measured 2026-08-05), and prod's API
 * UA-blocks non-browser agents (g47) — so the server fetches with a browser
 * User-Agent and the client stays same-origin. Read-only, no secrets, no
 * auth: it only relays what prod already serves publicly.
 *
 * Deliberately a plain `.ts`, not `.preview.ts`: in non-prod builds
 * `.preview.ts` is a page EXTENSION (next.config.js pageExtensions), so the
 * route would answer on a different path in dev than in a production build.
 * The env guard below is what keeps it out of prod — the suffix never
 * protected anything anyway (g53).
 */

const PROD_BASE = "https://dlogos.xyz";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,80}$/;
const TIMEOUT_MS = 15000;

async function prodGet(path: string): Promise<{ success?: boolean; data?: Record<string, unknown> }> {
  const res = await fetch(`${PROD_BASE}${path}`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json();
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") {
    return res.status(404).json(errorResponse("not-found"));
  }
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("method-not-allowed"));
  }
  const slug = typeof req.query.slug === "string" ? req.query.slug.trim().toLowerCase() : "";
  if (!SLUG_RE.test(slug)) {
    return res.status(400).json(errorResponse("invalid-slug", "That slug does not look like a dLogos podcast slug."));
  }

  try {
    const podcastBody = await prodGet(`/api/v2/podcasts?slug=${encodeURIComponent(slug)}`);
    const podcast = podcastBody.data?.podcast as { id?: string } | undefined;
    if (!podcastBody.success || !podcast?.id) {
      return res
        .status(404)
        .json(errorResponse("podcast-not-found", `No podcast with slug "${slug}" on dlogos.xyz.`));
    }

    // Both best-effort: a feed that times out must not take the identity
    // tailoring down with it. Failures are reported, never swallowed.
    const warnings: string[] = [];
    const [noms, eps] = await Promise.all([
      prodGet(`/api/v2/podcasts/${podcast.id}/nominations?items_per_page=12&current_page=1`).catch((e: Error) => {
        console.error("[prototypes/host-studio-4-prod] nominations fetch failed", e);
        warnings.push("nominations unavailable");
        return null;
      }),
      prodGet(`/api/v2/podcasts/${podcast.id}/episodes-rss`).catch((e: Error) => {
        console.error("[prototypes/host-studio-4-prod] episodes fetch failed", e);
        warnings.push("episodes unavailable");
        return null;
      }),
    ]);

    return res.status(200).json(
      successResponse({
        podcast,
        nominations: (noms?.data?.nominations as unknown[]) ?? [],
        episodes: (eps?.data?.episodes as unknown[]) ?? [],
        warnings,
      })
    );
  } catch (e) {
    console.error("[prototypes/host-studio-4-prod] prod fetch failed", e);
    return res
      .status(502)
      .json(errorResponse("prod-fetch-failed", "Couldn't reach dlogos.xyz to load that podcast."));
  }
}
