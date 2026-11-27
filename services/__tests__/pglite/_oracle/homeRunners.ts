// FROZEN ORACLE (2026-10-21, base c5fd003dc): the runners perf/home-data-path turned into builders, as they
// were, kept only so homeBundles.pglite.ts proves the runners and the dashboard's bundles return the same
// bytes. Never import it from app code.
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { nominationBoosts as nb, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { toHandle } from "@/services/profiles/identity";
import { listNominationsForPodcast, listNominationsForSpeaker, type RankedNomination } from "@/services/discovery";
import { unique } from "@/services/discovery/rows";
import type { MyBoostRow } from "@/services/boosts";
import type { ViewerAccount } from "@/services/profiles";

export async function getViewerAccount(db: Db, { profileId }: { profileId: string }): Promise<ViewerAccount | null> {
  const [row] = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      image_url: profiles.imageUrl,
      username: profiles.username,
      slug: profiles.slug,
      supabase_user_id: profiles.supabaseUserId,
      wallet_address: profiles.walletAddress,
    })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  return row ?? null;
}

export async function listPaidBoosts(db: Db, { profileId }: { profileId: string }): Promise<MyBoostRow[]> {
  const rows = await db
    .select({ podcastId: nb.podcastId, nomineeProfileId: nb.nomineeProfileId, xHandle: nb.xHandle, amountCents: nb.amountCents, paidAt: nb.paidAt })
    .from(nb)
    .where(and(eq(nb.profileId, profileId), isNotNull(nb.paidAt)))
    .orderBy(desc(nb.paidAt))
    .limit(500);
  return rows.map((r) => ({ podcast_id: r.podcastId, nominee_profile_id: r.nomineeProfileId, x_handle: r.xHandle, amount_cents: r.amountCents, paid_at: r.paidAt }));
}

const PAIRING_BOOST = 100_000;
const SPEAKER_SOURCE_BOOST = 1_000;
const PODCAST_SOURCE_BOOST = 500;

export async function listRecommendedNominations(
  db: Db,
  { podcastIds, xHandles, limit = 8 }: { podcastIds: readonly string[]; xHandles: readonly string[]; limit?: number },
): Promise<RankedNomination[]> {
  const shows = new Set(unique(podcastIds));
  const handles = unique(xHandles.map(toHandle));
  const people = handles.length ? (await db.select({ id: profiles.id }).from(profiles).where(inArray(profiles.xHandle, handles))).map((p) => p.id) : [];
  const picked = new Set(people);
  if (shows.size === 0 && picked.size === 0) return [];

  const perSource = Math.max(limit, 6);
  const [bySpeaker, byPodcast] = await Promise.all([
    Promise.all(people.map((nomineeProfileId) => listNominationsForSpeaker(db, { nomineeProfileId, limit: perSource }))),
    Promise.all(Array.from(shows).map((podcastId) => listNominationsForPodcast(db, { podcastId, limit: perSource }))),
  ]);

  const scored = new Map<string, { nomination: RankedNomination; score: number }>();
  const ingest = (nomination: RankedNomination, boost: number) => {
    const key = `${nomination.podcast.id}:${nomination.nominee.id}`;
    const pairing = shows.has(nomination.podcast.id) && picked.has(nomination.nominee.id);
    const score = nomination.votes + boost + (pairing ? PAIRING_BOOST : 0);
    const seen = scored.get(key);
    if (seen) seen.score = Math.max(seen.score, score) + boost;
    else scored.set(key, { nomination, score });
  };
  bySpeaker.flat().forEach((n) => ingest(n, SPEAKER_SOURCE_BOOST));
  byPodcast.flat().forEach((n) => ingest(n, PODCAST_SOURCE_BOOST));

  return Array.from(scored.values())
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.nomination.votes - a.nomination.votes ||
        Date.parse(b.nomination.lastVoteAt ?? "") - Date.parse(a.nomination.lastVoteAt ?? ""),
    )
    .slice(0, limit)
    .map((s) => s.nomination);
}
