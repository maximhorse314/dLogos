"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import type { PledgeContract } from "@/interfaces/pledge";
import { getPledgeLeaderboard, listBackerPledges } from "@/services/pledges";
import { getViewerBoostTotal, listBoostHistory } from "@/services/boosts";
import { buildSupporterRows } from "@/lib/nomination/supporterRows";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";

/**
 * The backer's own pledges, for the islands outside `/pledges` that show them (the owner's strip on
 * their profile, the home dashboard's Pledges cell). Like the `/pledges` actions it takes the
 * fan's Supabase access token and `guard` verifies it (`fanToken`: money ownership is Supabase-user
 * keyed), and it keeps the `GET /api/v2/pledges` route's rate limit and bucket.
 */

export async function loadMyPledges(accessToken: unknown): Promise<Envelope<PledgeContract[]>> {
  try {
    const { fanId } = await guard(
      {},
      { schema: z.object({}), auth: "fanToken", token: accessToken, limit: { key: "/api/v2/pledges", max: 60 }, messages: { sign_in: "Please sign in to see your pledges." } },
    );
    return ok(await callService(listBackerPledges, { profileId: fanId! }, (r) => (r.ok ? {} : { message: "We could not load your pledges. Please try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

export interface TopContributor {
  name: string;
  amountCents: number;
}

const TopInput = z.object({ kind: z.enum(["pledge", "boost"]), podcastId: z.string().uuid(), nomineeProfileId: z.string().uuid() });

/**
 * A money badge's "Top backers" / "Top boosters" (`ContributorsHover`, on the hover's first open):
 * the three largest named backers (the public leaderboard: private backers are never named), or
 * the three largest boosters among the nomination's latest ten paid boosts. Replaces the public
 * `pledge-leaderboard` / `boost-history` routes (same rate limits and buckets).
 */
export async function loadTopContributors(raw: unknown): Promise<Envelope<TopContributor[]>> {
  try {
    const kind = (raw as { kind?: unknown } | null)?.kind === "boost" ? "boost-history" : "pledge-leaderboard";
    const { input } = await guard(raw, { schema: TopInput, limit: { key: `/api/v2/podcasts/[id]/${kind}`, max: 60 } });
    const subject = { podcastId: input.podcastId, nomineeProfileId: input.nomineeProfileId };
    if (input.kind === "pledge") {
      const reply = await callService(getPledgeLeaderboard, { ...subject, limit: 3 }, (r) =>
        r.ok
          ? { data: r.data.slice(0, 3).map((entry) => ({ name: entry.display_name || "A backer", amountCents: Number(entry.total_amount_cents) || 0 })) }
          : { message: "We could not load the backers for this nomination." },
      );
      return ok(reply);
    }
    const reply = await callService(listBoostHistory, { ...subject, limit: 10 }, (r) => {
      if (!r.ok) return { message: "We could not load the boosters for this nomination." };
      const boosts = r.data.map((b) => ({ id: b.id, profileId: b.profile_id, displayName: b.display_name || "Supporter", avatarUrl: b.avatar_url, amountCents: b.amount_cents, at: b.paid_at }));
      return { data: buildSupporterRows({ boosts }, "boosters", 3).map((row) => ({ name: row.displayName, amountCents: row.boostCents })) };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const MyBoostInput = z.object({
  podcastId: z.string().uuid(),
  nomineeProfileId: z.string().uuid().nullable(),
  xHandle: z.string().max(64).nullable(),
});

/**
 * The signed-in viewer's own paid boosts on a nomination, for the share sheet's event (`RallyStep`).
 * The viewer is the identity cookie's (a boost's attribution, never proof of money); signed out is
 * 0. Replaces the viewer half of `GET /api/v2/podcasts/[id]/boost-summary` (same rate limit).
 */
export async function loadMyBoostCents(raw: unknown): Promise<Envelope<number>> {
  try {
    const { input, viewer } = await guard(raw, { schema: MyBoostInput, limit: { key: "/api/v2/podcasts/[id]/boost-summary", max: 60 } });
    if (!viewer) return ok({ data: 0 });
    const reply = await callService(getViewerBoostTotal, { ...input, profileId: viewer.profile_id }, (r) => (r.ok ? { data: r.data.my_amount_cents } : {}));
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
