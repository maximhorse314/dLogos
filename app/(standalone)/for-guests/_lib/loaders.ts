import { cache } from "react";
import { cacheLife } from "next/cache";
import type { RankedNomination } from "@/services/discovery";
import { rankedNominations, rankedPodcasts, siteTotals } from "@/app/_shared/lib/discovery";
import { nominationVoters, speakerQuestions, speakerTotals } from "@/app/_shared/lib/showcase";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { Unusable, artworkLoads, faceUrl, photoLoads, readRecentFans, usable } from "../../_audience/media";
import { letterInitials } from "../../_audience/format";
import type { FanFace, HeroShow, LiveQuestion, LiveShow, LiveSpeaker } from "./types";

/**
 * /FOR-GUESTS' READS, built at deploy (`cacheLife("deploy")`, docs/playbooks/caching.md §4): the
 * page is the same for everyone, so `next build` renders it whole. Each read is `cache()`d around
 * a `"use cache"` body and degrades on its own (`createDeployRead`: a read that fails while
 * building is read again per request, never baked in empty). An empty or unusable answer (`Unusable`) is held for seconds,
 * so the build leaves a per-request hole for it too; the section hides its piece instead of printing a zero.
 *
 * Photos and artwork are HEAD-checked (`_audience/media.ts`), once per build.
 */

const read = createDeployRead("for-guests");

const HERO_COUNT = 8;
const TOP_NOMINATIONS = 60;
/** Shows on the live page preview. */
const LIVE_SHOWS = 4;
/** People considered for the live page, and how many of them are read in full. */
const LIVE_CANDIDATES = 8;
const LIVE_TRIES = 3;
const QUESTIONS_PER_SHOW = 3;
const FACES_PER_SHOW = 5;
const FAN_COUNT = 14;
const TRY_COUNT = 3;
const TRY_MAX_CHARS = 22;

/** The shows fans asked for most, with live artwork, weighted by their votes. */
async function heroShowsRead(): Promise<HeroShow[]> {
  const candidates = (await rankedPodcasts({ sort: "votes", limit: HERO_COUNT * 3 }))
    .flatMap((p) => (p.imageUrl && p.name.trim() ? [{ name: p.name.trim(), image: p.imageUrl, votes: p.votes }] : []))
    .slice(0, HERO_COUNT * 2);
  const live = await Promise.all(candidates.map((c) => artworkLoads(c.image)));
  const shows = candidates.filter((_, i) => live[i]).slice(0, HERO_COUNT);
  if (shows.length < 3) throw new Unusable("hero shows: too few with live artwork");
  const max = Math.max(1, ...shows.map((s) => s.votes));
  // A square root keeps the quieter shows visible next to the loudest one.
  return shows.map((s) => ({ name: s.name, initials: letterInitials(s.name), image: s.image, weight: Math.sqrt(s.votes / max) }));
}

async function heroShowsCached(): Promise<HeroShow[] | null> {
  "use cache";
  const value = await usable("for-guests heroShows", heroShowsRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

interface Person {
  id: string;
  slug: string;
  name: string;
  raw: string | null;
  votes: number;
  shows: number;
}

const topNominations = cache(async (): Promise<RankedNomination[]> => {
  const rows = await rankedNominations({ limit: TOP_NOMINATIONS });
  if (rows.length === 0) throw new Unusable("top nominations: empty");
  return rows;
});

/** The nominees in the top nominations, one entry per person, with their shows and votes summed. */
function peopleOf(rows: RankedNomination[]): Person[] {
  const people = new Map<string, Person>();
  for (const row of rows) {
    if (!row.nominee.slug) continue;
    const person = people.get(row.nominee.id) ?? { id: row.nominee.id, slug: row.nominee.slug, name: row.nominee.name, raw: row.nominee.imageUrl, votes: 0, shows: 0 };
    person.votes += row.votes;
    person.shows += 1;
    people.set(row.nominee.id, person);
  }
  return Array.from(people.values());
}

/**
 * The questions for this speaker on each show: the top few by upvotes, and how many the
 * nomination holds in all. The top few are the ones fans stand behind: filed by a fan, or drafted
 * by our seeding and upvoted by at least one fan. A seeded question nobody voted for is counted,
 * never shown as something "fans want asked".
 */
async function readQuestions(profileId: string, podcastIds: string[]): Promise<Map<string, { top: LiveQuestion[]; total: number }>> {
  const byShow = new Map<string, { asked: (LiveQuestion & { filed: boolean })[]; total: number }>();
  for (const row of await speakerQuestions(profileId, podcastIds)) {
    const text = row.title.trim().replace(/\s+/g, " ");
    if (!text) continue;
    const entry = byShow.get(row.podcastId) ?? { asked: [], total: 0 };
    entry.total += 1;
    if (row.filed || row.votes > 0) entry.asked.push({ id: row.id, text, votes: row.votes, filed: row.filed });
    byShow.set(row.podcastId, entry);
  }
  return new Map(
    Array.from(byShow, ([podcastId, { asked, total }]) => [
      podcastId,
      {
        top: [...asked]
          .sort((a, b) => b.votes - a.votes || Number(b.filed) - Number(a.filed))
          .slice(0, QUESTIONS_PER_SHOW)
          .map(({ id, text, votes }) => ({ id, text, votes })),
        total,
      },
    ]),
  );
}

/** The latest public voters on each show with a photo that still loads (the fan rule applied by the service). */
async function readShowFans(profileId: string, board: RankedNomination[]): Promise<Map<string, FanFace[]>> {
  const voters = await nominationVoters(
    board.map((n) => ({ podcastId: n.podcast.id, nomineeProfileId: profileId })),
    FACES_PER_SHOW + 4,
  );
  const fans = new Map<string, FanFace[]>();
  await Promise.all(
    board.map(async (n) => {
      const candidates = (voters.get(`${n.podcast.id}:${profileId}`) ?? []).filter((f) => f.imageUrl).slice(0, FACES_PER_SHOW + 2);
      const live = await Promise.all(candidates.map((f) => photoLoads(f.imageUrl)));
      fans.set(
        n.podcast.id,
        candidates
          .filter((_, i) => live[i])
          .slice(0, FACES_PER_SHOW)
          .flatMap((f) => {
            const image = faceUrl(f.imageUrl);
            return image ? [{ name: f.name, image }] : [];
          }),
      );
    }),
  );
  return fans;
}

/**
 * A real speaker page, read the way /profiles/<slug> reads it. Candidates are the people fans have
 * asked for on the most shows (votes break ties), those with a photo that still loads first. Of
 * the first few, the page shown is the one with the most questions fans stand behind, so the
 * preview has something to show when a show is picked.
 */
async function liveSpeakerRead(): Promise<LiveSpeaker> {
  const people = peopleOf(await topNominations())
    // Several shows make a better board; past three, votes decide.
    .sort((a, b) => Math.min(b.shows, 3) - Math.min(a.shows, 3) || b.votes - a.votes)
    .slice(0, LIVE_CANDIDATES);
  const photos = await Promise.all(people.map((p) => photoLoads(p.raw)));
  const ordered = [...people.filter((_, i) => photos[i]), ...people.filter((_, i) => !photos[i])].slice(0, LIVE_TRIES);
  if (ordered.length === 0) throw new Unusable("live speaker: no candidates");

  let best: { person: Person; board: RankedNomination[]; questions: Map<string, { top: LiveQuestion[]; total: number }>; score: number } | null = null;
  for (const person of ordered) {
    const board = (await rankedNominations({ nomineeProfileId: person.id, limit: LIVE_SHOWS })).filter((n) => n.podcast.slug);
    if (board.length === 0) continue;
    const questions = await readQuestions(person.id, board.map((n) => n.podcast.id));
    const score = board.reduce((sum, n) => sum + (questions.get(n.podcast.id)?.top.length ?? 0), 0);
    if (!best || score > best.score) best = { person, board, questions, score };
    // Good enough: questions on most of the board. Stop reading further people.
    if (score >= QUESTIONS_PER_SHOW + 1) break;
  }
  if (!best) throw new Unusable("live speaker: no readable board");
  const { person, board, questions } = best;

  const [totals, fans, artworkLive] = await Promise.all([
    speakerTotals([person.id]),
    readShowFans(person.id, board),
    Promise.all(board.map((n) => artworkLoads(n.podcast.imageUrl))),
  ]);
  const stats = totals.get(person.id) ?? { votes: 0, shows: board.length, fans: 0 };

  const shows: LiveShow[] = board.map((n, i) => {
    const asked = questions.get(n.podcast.id);
    return {
      id: n.podcast.id,
      name: n.podcast.name,
      initials: letterInitials(n.podcast.name),
      image: artworkLive[i] ? n.podcast.imageUrl : null,
      votes: n.votes,
      href: `/podcasts/${n.podcast.slug}/guests/${person.slug}`,
      questions: asked?.top ?? [],
      questionTotal: asked?.total ?? 0,
      fans: fans.get(n.podcast.id) ?? [],
    };
  });

  return {
    name: person.name,
    initials: letterInitials(person.name),
    slug: person.slug,
    image: photos[people.indexOf(person)] ? faceUrl(person.raw) : null,
    totalVotes: stats.votes,
    showCount: stats.shows,
    fanCount: stats.fans,
    shows,
  };
}

async function liveSpeakerCached(): Promise<LiveSpeaker | null> {
  "use cache";
  const value = await usable("for-guests liveSpeaker", liveSpeakerRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

/** Real nominee names for the search's "Try" chips, short enough to read as a chip. */
async function triesRead(): Promise<string[]> {
  const names = peopleOf(await topNominations())
    .sort((a, b) => b.votes - a.votes)
    .map((p) => p.name.trim())
    .filter((name) => name.length > 0 && name.length <= TRY_MAX_CHARS);
  const tries = Array.from(new Set(names)).slice(0, TRY_COUNT);
  if (tries.length === 0) throw new Unusable("tries: none");
  return tries;
}

async function triesCached(): Promise<string[] | null> {
  "use cache";
  const value = await usable("for-guests tries", triesRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

async function fansRead(): Promise<FanFace[]> {
  return readRecentFans(FAN_COUNT);
}

async function fansCached(): Promise<FanFace[] | null> {
  "use cache";
  const value = await usable("for-guests fans", fansRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

async function speakerTotalRead(): Promise<number> {
  const { speakers } = await siteTotals();
  if (!speakers) throw new Unusable("speaker total: unknown");
  return speakers;
}

async function speakerTotalCached(): Promise<number | null> {
  "use cache";
  const value = await usable("for-guests speakerTotal", speakerTotalRead);
  if (value === null) cacheLife("seconds");
  else cacheLife("deploy");
  return value;
}

export const loadHeroShows = cache(() => read("hero", async () => (await heroShowsCached()) ?? [] as HeroShow[], [] as HeroShow[]));
export const loadLiveSpeaker = cache(() => read("live", async () => (await liveSpeakerCached()) ?? null as LiveSpeaker | null, null as LiveSpeaker | null));
export const loadTries = cache(() => read("tries", async () => (await triesCached()) ?? [] as string[], [] as string[]));
export const loadFans = cache(() => read("fans", async () => (await fansCached()) ?? [] as FanFace[], [] as FanFace[]));
export const loadSpeakerTotal = cache(() => read("speakerTotal", async () => (await speakerTotalCached()) ?? null as number | null, null as number | null));
