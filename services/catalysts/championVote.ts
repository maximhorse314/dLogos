import { inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcasts, profiles } from "@/db/schema";
import type { ChampionVote, ChampionVoteTarget, ChampionVoter, ClaimedNomination } from "./types";

/**
 * Championing a nomination also counts as the champion's vote on it ("voting with X").
 * `claimCatalyst` casts it in the claim's transaction (`votes.castPublicVote`). This gathers what
 * that needs: the champion's own profile, name and email, and the show and guest of each
 * nomination this claim made theirs. A nomination claimed before this call casts nothing again;
 * a champion with no email casts nothing.
 */
export async function loadChampionVote(
  db: Db,
  { nominations, voter }: { nominations: ClaimedNomination[]; voter: Omit<ChampionVoter, "email"> & { email: string | null } },
): Promise<ChampionVote | null> {
  const fresh = nominations.filter((n) => n.newlyClaimed);
  const email = voter.email?.trim().toLowerCase();
  if (fresh.length === 0 || !email) return null;

  const podcastIds = Array.from(new Set(fresh.map((n) => n.podcastId)));
  const nomineeIds = Array.from(new Set(fresh.map((n) => n.nomineeProfileId)));
  const [podcastRows, nomineeRows] = await Promise.all([
    db.select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug }).from(podcasts).where(inArray(podcasts.id, podcastIds)),
    db
      .select({ id: profiles.id, slug: profiles.slug, xHandle: profiles.xHandle, firstName: profiles.firstName, lastName: profiles.lastName })
      .from(profiles)
      .where(inArray(profiles.id, nomineeIds)),
  ]);
  const podcastById = new Map(podcastRows.map((p) => [p.id, p]));
  const nomineeById = new Map(nomineeRows.map((p) => [p.id, p]));

  const targets: ChampionVoteTarget[] = [];
  for (const n of fresh) {
    const podcast = podcastById.get(n.podcastId);
    const nominee = nomineeById.get(n.nomineeProfileId);
    // A vote names its guest by slug (the share cards and the favourite follow it).
    if (!podcast || !nominee?.slug) continue;
    targets.push({
      catalystId: n.catalystId,
      podcast: { id: podcast.id, name: podcast.name, slug: podcast.slug },
      nominee: { id: nominee.id, slug: nominee.slug, x_handle: nominee.xHandle, first_name: nominee.firstName, last_name: nominee.lastName },
    });
  }
  if (targets.length === 0) return null;
  return { voter: { ...voter, email }, targets };
}
