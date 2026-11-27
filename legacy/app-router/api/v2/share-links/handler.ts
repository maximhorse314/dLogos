import type { NextApiRequest, NextApiResponse } from "next";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { parseShareLinkKey, shareLinkFromAlias, shareLinkKey, type ShareLink } from "@/lib/urlAliases/shareLink";
import { resolveShareRefs, type ResolvedIds } from "./resolveShareRefs";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { SITE_URL } from "@/lib/seo";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/share-links?refs=<kind~podcast~profile>,…[&fresh=1]
 *
 * The share link for each ref, from the view `share_link_aliases` (the newest
 * enabled admin alias, else the nomination's auto alias). PUBLIC because the
 * answer is a public URL and share buttons render for anonymous visitors. Read
 * with the service role: the table and the view are revoked from anon.
 *
 * BATCHED: every share button rendered in the same tick asks once
 * (`shareLinkClient.requestShareLink`), so a grid of cards is one call.
 *
 * `fresh=1` answers no-store. The card mint path asks fresh because it can run
 * right after an admin changed a link, and a CDN copy of the old answer would
 * print the old link on the new card.
 */
const MAX_REFS = 50;
const CACHED = "public, s-maxage=60, stale-while-revalidate=300";
const TAG = "[share-links GET]";
const COLUMNS = "entity_type, podcast_id, profile_id, alias";

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v ?? "").trim();
}

interface ViewRow {
  entity_type: ShareEntityRef["kind"];
  podcast_id: string | null;
  profile_id: string | null;
  alias: string;
}

type Read = PromiseLike<{ data: unknown; error: unknown }>;

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 240, windowMs: 60_000 },
  });
  if (!security || !("success" in security) || !security.success) return;

  const keys = Array.from(
    new Set(
      one(req.query.refs)
        .split(",")
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
  const refs = keys.map(parseShareLinkKey).filter((r): r is ShareEntityRef => r !== null);
  if (!refs.length || keys.length > MAX_REFS) {
    return res.status(400).json(errorResponse("bad_request", "Pick up to 50 pages to load share links for."));
  }

  try {
    const client = createBackendServiceRoleClient();
    const ids = await resolveShareRefs(client, refs);

    const resolvedOf = (kind: ShareEntityRef["kind"]): ResolvedIds[] =>
      refs
        .filter((r) => r.kind === kind)
        .map((r) => ids.get(shareLinkKey(r)!))
        .filter((v): v is ResolvedIds => !!v);
    const noms = resolvedOf("nomination").filter((v) => v.podcastId && v.profileId);
    const pods = resolvedOf("podcast").filter((v) => v.podcastId);
    const spks = resolvedOf("speaker").filter((v) => v.profileId);

    const reads: Read[] = [];
    if (noms.length) {
      reads.push(
        client
          .from("share_link_aliases")
          .select(COLUMNS)
          .eq("entity_type", "nomination")
          .in("podcast_id", noms.map((v) => v.podcastId!))
          .in("profile_id", noms.map((v) => v.profileId!)),
      );
    }
    if (pods.length) {
      reads.push(client.from("share_link_aliases").select(COLUMNS).eq("entity_type", "podcast").in("podcast_id", pods.map((v) => v.podcastId!)));
    }
    if (spks.length) {
      reads.push(client.from("share_link_aliases").select(COLUMNS).eq("entity_type", "speaker").in("profile_id", spks.map((v) => v.profileId!)));
    }

    const rows: ViewRow[] = [];
    for (const r of await Promise.all(reads)) {
      if (r.error) throw r.error;
      rows.push(...((r.data ?? []) as ViewRow[]));
    }

    const links: Record<string, ShareLink | null> = {};
    for (const ref of refs) {
      const key = shareLinkKey(ref)!;
      const id = ids.get(key);
      const row = id
        ? rows.find(
            (w) =>
              w.entity_type === ref.kind &&
              (ref.kind === "speaker" || w.podcast_id === id.podcastId) &&
              (ref.kind === "podcast" || w.profile_id === id.profileId),
          )
        : undefined;
      links[key] = row ? shareLinkFromAlias(row.alias, SITE_URL) : null;
    }

    res.setHeader("Cache-Control", one(req.query.fresh) === "1" ? "no-store" : CACHED);
    return res.status(200).json(successResponse({ links }));
  } catch (error) {
    console.error(`${TAG} read failed:`, error);
    return res.status(500).json(errorResponse("read_failed", "Could not load share links right now."));
  }
}
