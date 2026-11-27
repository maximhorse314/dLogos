import type { NextApiRequest, NextApiResponse } from "next";
import { getTweet } from "react-tweet/api";
import { requireAdmin } from "@/lib/api/adminGate";
import { sendServiceResult } from "@/lib/api/serviceResult";
import { errorResponse } from "@/utils/apiHelpers";
import { SITE_URL } from "@/lib/seo";
import { ApifyService } from "@/services/apify";
import { storeXPhoto } from "@/services/profilePhotoService";
import { inviteCatalyst, listNominationCatalystInvites, type InviteDeps } from "@/services/catalysts";
import { isDemoMode } from "@/mocks/demo/flags";
import { CatalystInviteBodySchema, CatalystListQuerySchema } from "@/schemas/catalysts";
import type { ApiResponse } from "@/types/api";

/**
 * /api/v2/admin/catalysts (admins only)
 *   GET  ?podcast_id&nominee_profile_id  a nomination's invited and championing catalysts
 *   POST { podcast_id, nominee_profile_id, post_url? , handle? }  invite someone to claim it
 */

const X_POST_FETCH: RequestInit = { cache: "no-store" };

/**
 * Demo mode reaches no real host (docs/architecture/demo-mode.md): a post cannot be read
 * there, so an invite by post answers that X is unavailable, and an invite by handle makes
 * the profile from the handle alone, with no scrape and no photo.
 */
function demoDeps(): InviteDeps {
  return {
    getTweet: async () => {
      throw new Error("demo mode reads no posts from X");
    },
    storePhoto: async () => null,
  };
}

function originOf(req: NextApiRequest): string {
  const host = typeof req.headers.host === "string" ? req.headers.host : null;
  if (!host) return SITE_URL;
  const proto = typeof req.headers["x-forwarded-proto"] === "string" ? req.headers["x-forwarded-proto"].split(",")[0] : null;
  return `${proto ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https")}://${host}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const admin = await requireAdmin(req, res, { allowedMethods: ["GET", "POST"], rateLimit: { maxRequests: 30, windowMs: 60_000 } });
  if (!admin) return;

  if (req.method === "GET") {
    const query = CatalystListQuerySchema.safeParse(req.query);
    if (!query.success) {
      return res.status(400).json(errorResponse("invalid_query", "That nomination is not valid."));
    }
    const result = await listNominationCatalystInvites(admin.serviceClient, {
      podcastId: query.data.podcast_id,
      nomineeProfileId: query.data.nominee_profile_id,
    });
    return sendServiceResult(res, result);
  }

  const body = CatalystInviteBodySchema.safeParse(req.body);
  if (!body.success) {
    return res.status(400).json(errorResponse("invalid_invite", "Paste a link to the person's post on X, or their X handle."));
  }
  const deps: InviteDeps = isDemoMode()
    ? demoDeps()
    : (() => {
        const apify = new ApifyService();
        return {
          getTweet: (id: string) => getTweet(id, X_POST_FETCH),
          getXProfile: (username: string) => apify.getUserProfile(username),
          storePhoto: (url: string | null) => storeXPhoto(url, admin.serviceClient),
        };
      })();
  const result = await inviteCatalyst(
    admin.serviceClient,
    {
      podcastId: body.data.podcast_id,
      nomineeProfileId: body.data.nominee_profile_id,
      postUrl: body.data.post_url || undefined,
      handle: body.data.handle,
      origin: originOf(req),
    },
    deps,
  );
  return sendServiceResult(res, result);
}
