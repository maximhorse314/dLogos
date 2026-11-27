import { cache } from "react";
import { cacheLife } from "next/cache";
import { rankedNominations, siteTotals } from "@/app/_shared/lib/discovery";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { Unusable, artworkLoads, faceUrl, photoLoads, readRecentFans, usable } from "../../_audience/media";
import { letterInitials } from "../../_audience/format";
import type { BeneficiariesTotals, Conversation, FanFace } from "./types";

/**
 * /FOR-BENEFICIARIES' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4):
 * the page is the same for everyone, so `next build` renders it whole. Each read is `cache()`d
 * around a `"use cache"` body and degrades on its own (`createDeployRead`: a read that fails while
 * building is read again per request, never baked in empty). An empty or unusable answer (`Unusable`) is held for seconds,
 * so the build leaves a per-request hole for it too; the section hides its piece instead of printing a zero.
 */

const read = createDeployRead("for-beneficiaries");

/** Conversations on the hero's orbit. */
const CONVERSATION_COUNT = 5;
/** Nominations read to find them: one per show and one per guest, with live photos. */
const NOMINATION_SCAN = 40;
/** Fans flying from the conversations to the cause, and in the closing row. */
const FAN_COUNT = 10;

/**
 * The most-voted nominations, one per show and one per guest so the orbit holds five different
 * conversations. Pairs whose photo and artwork both still load come first; a pair with one live
 * mark can fill a seat, never one with none.
 */
async function conversationsRead(): Promise<Conversation[]> {
  const rows = await rankedNominations({ limit: NOMINATION_SCAN });
  const seenShows = new Set<string>();
  const seenGuests = new Set<string>();
  const candidates = rows
    .filter((row) => {
      if (!row.nominee.slug || seenShows.has(row.podcast.id) || seenGuests.has(row.nominee.id)) return false;
      seenShows.add(row.podcast.id);
      seenGuests.add(row.nominee.id);
      return true;
    })
    .slice(0, CONVERSATION_COUNT * 2);
  const [photos, artworks] = await Promise.all([
    Promise.all(candidates.map((c) => photoLoads(c.nominee.imageUrl))),
    Promise.all(candidates.map((c) => artworkLoads(c.podcast.imageUrl))),
  ]);
  const scored = candidates.map((c, i) => ({ row: c, photo: photos[i], artwork: artworks[i] }));
  const picked = [...scored.filter((c) => c.photo && c.artwork), ...scored.filter((c) => c.photo !== c.artwork)].slice(0, CONVERSATION_COUNT);
  if (picked.length < 3) throw new Unusable("conversations: too few with live photos or artwork");
  return picked.map(({ row, photo, artwork }) => ({
    key: `${row.podcast.id}:${row.nominee.slug}`,
    guest: row.nominee.name,
    guestInitials: letterInitials(row.nominee.name),
    guestImage: photo ? faceUrl(row.nominee.imageUrl) : null,
    show: row.podcast.name,
    showInitials: letterInitials(row.podcast.name),
    showImage: artwork ? row.podcast.imageUrl : null,
    votes: row.votes,
  }));
}

async function conversationsCached(): Promise<Conversation[] | null> {
  "use cache";
  const value = await usable("for-beneficiaries conversations", conversationsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

async function fansRead(): Promise<FanFace[]> {
  return readRecentFans(FAN_COUNT);
}

async function fansCached(): Promise<FanFace[] | null> {
  "use cache";
  const value = await usable("for-beneficiaries fans", fansRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

async function totalsRead(): Promise<BeneficiariesTotals> {
  const totals = await siteTotals();
  if (!totals.nominations || !totals.votes) throw new Unusable("totals: unknown");
  return { nominations: totals.nominations, votes: totals.votes };
}

async function totalsCached(): Promise<BeneficiariesTotals | null> {
  "use cache";
  const value = await usable("for-beneficiaries totals", totalsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

export const loadConversations = cache(() => read("conversations", async () => (await conversationsCached()) ?? [] as Conversation[], [] as Conversation[]));
export const loadFans = cache(() => read("fans", async () => (await fansCached()) ?? [] as FanFace[], [] as FanFace[]));
export const loadTotals = cache(() => read("totals", async () => (await totalsCached()) ?? null as BeneficiariesTotals | null, null as BeneficiariesTotals | null));
