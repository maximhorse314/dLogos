import type { NextApiRequest, NextApiResponse } from "next";

/**
 * Live nominations for the Dialogue Wall prototype, read from PRODUCTION.
 *
 * Server-side because prod's public API rejects non-browser user agents (g47),
 * and because a preview deployment's own API reads STAGING — whose vote counts
 * are nothing like the ones this wall is meant to show. One hop, prod numbers,
 * on every environment.
 *
 * Deliberately NOT a `.preview.ts` file: outside a production build that suffix
 * is a page EXTENSION, so the same file would answer on a different path in dev
 * than in prod. It carries the same env guard the page does instead.
 */

const PROD_HOTTEST = "https://dlogos.xyz/api/v2/nominations/hottest";
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const DEFAULT_LIMIT = 60;
const TIMEOUT_MS = 12_000;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") {
    return res.status(404).json({
      success: false,
      data: null,
      message: "Not found.",
      error: "PREVIEW_ROUTES_DISABLED",
    });
  }

  const limit = Number(req.query.limit) || DEFAULT_LIMIT;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const upstream = await fetch(`${PROD_HOTTEST}?limit=${limit}`, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return res.status(502).json({
        success: false,
        data: null,
        message: "Could not reach the live nominations just now.",
        error: `UPSTREAM_${upstream.status}`,
      });
    }

    const body = await upstream.json();
    // Cache at the edge: the wall does not need second-by-second vote counts,
    // and every visitor otherwise re-runs prod's heaviest public aggregation.
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    return res.status(200).json({
      success: true,
      data: { nominations: body?.data?.nominations ?? [] },
      message: "Live nominations loaded.",
      error: null,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return res.status(504).json({
      success: false,
      data: null,
      message: "Could not reach the live nominations just now.",
      error: aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNREACHABLE",
    });
  } finally {
    clearTimeout(timer);
  }
}
