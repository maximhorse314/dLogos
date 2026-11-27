import type { NextApiRequest, NextApiResponse } from "next";

/**
 * The people who already asked for a nomination, read from PRODUCTION.
 *
 * Same reasoning as pages/api/prototypes/dialogue-wall-nominations.ts, and the
 * same two reasons it has to be server-side: prod's public API rejects
 * non-browser user agents (g47), and this app's own API reads STAGING, whose
 * nomination_signatures are test rows ("asdasd", "anonymous_86", every
 * avatar null). A supporter row is about faces, so staging data makes the
 * feature look broken rather than empty.
 *
 * Two upstream hops, because this prototype's data carries a podcast SLUG and
 * the signatures route is keyed by podcast ID:
 *   1. /api/v2/podcasts?slug=…
 *   2. /api/v2/podcasts/{id}/nominations/{handle}/signatures?public_only=true
 *
 * Both are public reads. Nothing is written anywhere, here or upstream.
 *
 * Deliberately NOT a `.preview.ts` file: outside a production build that
 * suffix is a page EXTENSION, so the same file would answer on a different
 * path in dev than in prod (g53). It carries the same env guard the page does.
 */

const PROD = "https://dlogos.xyz";
/**
 * Prod's public avatars bucket.
 *
 * profiles.image_url is very often a BARE FILENAME, and the app's own
 * getAvatarImageUrl resolves one against whatever Supabase project the
 * CURRENT environment points at. Locally and on a branch preview that is
 * staging, so every prod supporter's photo resolved to a staging URL that
 * 404s and the whole row fell back to initials. These rows came from prod, so
 * their filenames are resolved against prod here, once, server-side.
 */
const PROD_AVATARS = "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/avatars";
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const TIMEOUT_MS = 12_000;
const MAX_LIMIT = 24;

interface UpstreamSignature {
  id?: string;
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  signer?: { avatar_url?: string | null; image_url?: string | null } | null;
}

/** Absolute already, or a bare filename resolved against prod's bucket. */
function prodAvatar(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return `${PROD_AVATARS}/${value.replace(/^\/+/, "")}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") {
    return res
      .status(404)
      .json({ success: false, data: null, message: "Not found.", error: "PREVIEW_ROUTES_DISABLED" });
  }

  const slug = typeof req.query.slug === "string" ? req.query.slug : "";
  const handle = typeof req.query.handle === "string" ? req.query.handle : "";
  const limit = Math.min(Number(req.query.limit) || 12, MAX_LIMIT);

  if (!slug || !handle) {
    return res.status(400).json({
      success: false,
      data: null,
      message: "Could not load supporters.",
      error: "MISSING_SLUG_OR_HANDLE",
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const get = (path: string) =>
    fetch(`${PROD}${path}`, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      signal: controller.signal,
    });

  try {
    const podRes = await get(`/api/v2/podcasts?slug=${encodeURIComponent(slug)}`);
    if (!podRes.ok) {
      return res.status(502).json({
        success: false,
        data: null,
        message: "Could not load supporters.",
        error: `UPSTREAM_PODCAST_${podRes.status}`,
      });
    }
    const podBody = await podRes.json();
    const podcastId: string | undefined =
      podBody?.data?.podcasts?.[0]?.id ?? podBody?.data?.podcast?.id;
    if (!podcastId) {
      // Not an error: a show prod does not carry simply has no supporters here.
      return res
        .status(200)
        .json({ success: true, data: { supporters: [], total: 0 }, message: "No supporters.", error: null });
    }

    const sigRes = await get(
      `/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(
        handle
      )}/signatures?public_only=true&page=1&limit=${limit}`
    );
    if (!sigRes.ok) {
      return res.status(502).json({
        success: false,
        data: null,
        message: "Could not load supporters.",
        error: `UPSTREAM_SIGNATURES_${sigRes.status}`,
      });
    }
    const sigBody = await sigRes.json();
    const rows: UpstreamSignature[] = sigBody?.data?.signatures ?? [];

    const supporters = rows
      .map((r, i) => ({
        id: String(r.id ?? i),
        name:
          r.display_name?.trim() ||
          [r.first_name, r.last_name].filter(Boolean).join(" ").trim() ||
          "Supporter",
        // The route's select names the column image_url but the response ships
        // it as avatar_url, which is what the engage modal reads. Take either.
        imageUrl: prodAvatar(r.signer?.avatar_url ?? r.signer?.image_url ?? ""),
      }))
      /*
       * Photos first. On this nomination only 2 of 24 supporters have one, so
       * taking the most recent handful gives a row of initials on a strip
       * whose entire job is faces.
       *
       * This orders a SAMPLE, it does not change a claim: the caption states
       * the real total and the row has never said it is the most recent N.
       * The alternative, dropping the photoless, would be worse: it would
       * imply everyone who asked has a face.
       */
      .sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)));

    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=900");
    return res.status(200).json({
      success: true,
      data: { supporters, total: sigBody?.data?.pagination?.total ?? supporters.length },
      message: "Supporters loaded.",
      error: null,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return res.status(504).json({
      success: false,
      data: null,
      message: "Could not load supporters.",
      error: aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNREACHABLE",
    });
  } finally {
    clearTimeout(timer);
  }
}
