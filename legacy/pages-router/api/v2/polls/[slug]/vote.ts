import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { castPollVote, getPollBySlug, isValidPollSlug } from "@/services/polls";
import { readServerIdentity } from "@/utils/serverIdentity";

/**
 * POST /api/v2/polls/[slug]/vote
 *
 * Anonymous voting is allowed by design, so this is a public route rather than
 * an authenticated one: a signed-out fan votes with the anon key their shallow
 * identity already carries, a signed-in one is attributed via the dlogos_user
 * cookie, and the profile always wins when both are present.
 *
 * That means the anon key is client-supplied and therefore spoofable. Accepted:
 * a poll result is a directional signal, one vote per key is enough to stop
 * casual double-voting, and nothing downstream ranks or books on this number.
 */
const VoteBody = z.object({
  option_id: z.string().uuid(),
  anon_id: z.string().min(8).max(128).optional(),
});

async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const security = await withPublicReadApi(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!security || !("success" in security) || !security.success) return;

  const raw = req.query.slug;
  const slug = Array.isArray(raw) ? raw[0] : raw;
  if (!slug || !isValidPollSlug(slug)) {
    return res.status(400).json(errorResponse("invalid_slug", "That poll link doesn't look right."));
  }

  const parsed = VoteBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_body", "That vote couldn't be read."));
  }

  let profileId: string | null = null;
  try {
    profileId = readServerIdentity(req)?.profile_id ?? null;
  } catch {
    profileId = null;
  }
  const anonId = profileId ? null : (parsed.data.anon_id ?? null);
  if (!profileId && !anonId) {
    return res
      .status(400)
      .json(errorResponse("no_voter_identity", "We couldn't identify your vote. Please reload and try again."));
  }

  try {
    const client = createBackendServiceRoleClient();
    const poll = await getPollBySlug(client, slug);
    if (!poll) {
      return res.status(404).json(errorResponse("poll_not_found", "That poll isn't available."));
    }

    const result = await castPollVote(client, {
      pollId: poll.id,
      optionId: parsed.data.option_id,
      profileId,
      anonId,
    });

    // Re-read so the caller gets the settled counts and can reveal immediately
    // rather than guessing at the new totals.
    const updated = await getPollBySlug(client, slug);

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json(
      successResponse(
        { poll: updated ?? poll, viewer: { votedOptionId: result.optionId }, recorded: result.recorded },
        result.recorded ? "Your vote is in." : "You had already voted in this poll.",
      ),
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[polls] vote failed:", detail);
    // Distinguish the two cases a caller can actually act on from a real fault.
    if (detail.includes("not open")) {
      return res.status(409).json(errorResponse("poll_closed", "This poll has already been decided."));
    }
    if (detail.includes("does not belong")) {
      return res.status(400).json(errorResponse("option_mismatch", "That option isn't on this poll."));
    }
    return res
      .status(500)
      .json(errorResponse("vote_failed", "Couldn't record your vote. Please try again."));
  }
}

export default handler;
