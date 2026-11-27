import { cache } from "react";
import { cacheLife } from "next/cache";
import { rankedNominations, siteTotals } from "@/app/_shared/lib/discovery";
import { nominationVoters, questions } from "@/app/_shared/lib/showcase";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { Unusable, faceUrl, photoLoads, readRecentFans, usable } from "../../_audience/media";
import { WALL_SHOWS } from "./wallShows";
import { letterInitials, shortName } from "./visuals";
import type { FanFace, FanRequest, GuestFace, WallShow } from "./types";

/**
 * /PODCASTERS' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4): the
 * page is the same for everyone, so `next build` renders it whole. Each read is `cache()`d around
 * a `"use cache"` body and degrades on its own (`createDeployRead`: a read that fails while
 * building is read again per request, never baked in empty). An empty or unusable answer (`Unusable`) is held for seconds,
 * so the build leaves a per-request hole for it too; the section hides its piece instead of printing a zero.
 *
 * Photos are HEAD-checked (`_audience/media.ts`), once per build. The wall of shows is not read
 * here: it is a committed snapshot (`wallShows.ts`, covers in public/podcasters/wall/) served as
 * static files, because 119 covers through the image optimizer blew through the firewall's 50
 * requests per 10 seconds per visitor on /_next/image.
 */

const read = createDeployRead("podcasters");

const TOP_NOMINATIONS = 24;
const GUEST_COUNT = 8;
const FAN_COUNT = 24;
const REQUEST_COUNT = 4;
const ASK_COUNT = 10;
const ASK_MIN = 16;
const ASK_MAX = 72;

/** A fan's name as the page prints it: first name and last initial, or the username when the name has no letters. */
const fanName = (fan: { firstName: string; lastName: string; username: string }) =>
  shortName([fan.firstName, fan.lastName].filter(Boolean).join(" ")) || shortName(fan.username);

const topNominations = cache(async () => {
  const rows = await rankedNominations({ limit: TOP_NOMINATIONS });
  if (rows.length === 0) throw new Unusable("top nominations: empty");
  return rows;
});

async function guestsRead(): Promise<GuestFace[]> {
  const people = new Map<string, { name: string; raw: string | null }>();
  for (const row of await topNominations()) {
    if (!people.has(row.nominee.id)) people.set(row.nominee.id, { name: row.nominee.name, raw: row.nominee.imageUrl });
  }
  const candidates = Array.from(people.values()).slice(0, GUEST_COUNT * 2);
  const live = await Promise.all(candidates.map((p) => photoLoads(p.raw)));
  const checked = candidates.map((p, i) => ({ ...p, live: live[i] }));
  // People with a working photo first; initials only fill seats nobody else can.
  const ordered = [...checked.filter((p) => p.live), ...checked.filter((p) => !p.live)];
  if (ordered.length === 0) throw new Unusable("guests: empty");
  return ordered.slice(0, GUEST_COUNT).map((p) => ({ name: p.name, initials: letterInitials(p.name), image: p.live ? faceUrl(p.raw) : null }));
}

async function guestsCached(): Promise<GuestFace[] | null> {
  "use cache";
  const value = await usable("podcasters guests", guestsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

/**
 * "Top requests": real fans and what they asked for. Walks the most-voted nominations in order
 * and pairs each with the latest fan who voted for it in public and has a photo that still loads
 * (a different fan per row). A nomination with no such fan is skipped, so every row leads with a
 * real person, shown as first name and last initial.
 */
async function requestsRead(): Promise<FanRequest[]> {
  const rows = (await topNominations()).filter((r) => r.podcast.slug).slice(0, REQUEST_COUNT * 2);
  const voters = await nominationVoters(
    rows.map((r) => ({ podcastId: r.podcast.id, nomineeProfileId: r.nominee.id })),
    12,
  );
  const used = new Set<string>();
  const requests: FanRequest[] = [];
  for (const row of rows) {
    if (requests.length === REQUEST_COUNT) break;
    const candidates = (voters.get(`${row.podcast.id}:${row.nominee.id}`) ?? [])
      .filter((f) => f.imageUrl && !used.has(f.id) && fanName(f) !== "")
      .slice(0, 4);
    const live = await Promise.all(candidates.map((f) => photoLoads(f.imageUrl)));
    const pick = candidates.find((_, k) => live[k]);
    const image = pick ? faceUrl(pick.imageUrl) : null;
    if (!pick || !image) continue;
    used.add(pick.id);
    const name = fanName(pick);
    const key = row.nominee.slug || row.nominee.xHandle;
    requests.push({
      key: `${row.podcast.id}:${key}`,
      guest: row.nominee.name,
      show: row.podcast.name,
      votes: row.votes,
      href: `/podcasts/${row.podcast.slug}/guests/${key}`,
      fan: { name, initials: letterInitials(name), image },
    });
  }
  if (requests.length === 0) throw new Unusable("requests: no fan with a live photo");
  return requests;
}

async function requestsCached(): Promise<FanRequest[] | null> {
  "use cache";
  const value = await usable("podcasters requests", requestsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

async function fansRead(): Promise<FanFace[]> {
  return readRecentFans(FAN_COUNT);
}

async function fansCached(): Promise<FanFace[] | null> {
  "use cache";
  const value = await usable("podcasters fans", fansRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

/** Short real questions fans filed, unattributed; on a quiet platform, the seeded ones fans voted on. */
async function asksRead(): Promise<string[]> {
  const pick = (rows: { title: string; votes: number }[]) =>
    rows
      .map((row) => ({ text: row.title.trim().replace(/\s+/g, " "), votes: row.votes }))
      .filter((q) => q.text.length >= ASK_MIN && q.text.length <= ASK_MAX && q.text.endsWith("?"))
      .sort((a, b) => b.votes - a.votes);
  let asks = pick(await questions(false, 400));
  if (asks.length < 4) asks = [...asks, ...pick(await questions(true, 400).catch(() => [])).filter((q) => q.votes > 0)];
  const seen = new Set<string>();
  const unique = asks.filter((q) => {
    const key = q.text.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length === 0) throw new Unusable("asks: none");
  return unique.slice(0, ASK_COUNT).map((q) => q.text);
}

async function asksCached(): Promise<string[] | null> {
  "use cache";
  const value = await usable("podcasters asks", asksRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

async function directoryTotalRead(): Promise<number> {
  const { podcasts } = await siteTotals();
  if (!podcasts) throw new Unusable("directory total: unknown");
  return podcasts;
}

async function directoryTotalCached(): Promise<number | null> {
  "use cache";
  const value = await usable("podcasters directoryTotal", directoryTotalRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

/** Hand-picked shows a host will recognise; each must be a real show in the wall snapshot. */
const TRY_SHOWS = ["The Joe Rogan Experience", "Dwarkesh Podcast", "Huberman Lab"];

function tryNames(wall: WallShow[]): string[] {
  const names = new Set(wall.map((s) => s.name));
  return TRY_SHOWS.filter((name) => names.has(name));
}

export const WALL = WALL_SHOWS;
export const TRIES = tryNames(WALL_SHOWS);

export const loadGuests = cache(() => read("guests", async () => (await guestsCached()) ?? [] as GuestFace[], [] as GuestFace[]));
export const loadRequests = cache(() => read("requests", async () => (await requestsCached()) ?? [] as FanRequest[], [] as FanRequest[]));
export const loadFans = cache(() => read("fans", async () => (await fansCached()) ?? [] as FanFace[], [] as FanFace[]));
export const loadAsks = cache(() => read("asks", async () => (await asksCached()) ?? [] as string[], [] as string[]));
export const loadDirectoryTotal = cache(() => read("directoryTotal", async () => (await directoryTotalCached()) ?? null as number | null, null as number | null));
