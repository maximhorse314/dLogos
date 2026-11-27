// ops-runner/src/scripts/podcast-index/selectTracked.ts
// Tracked-set proposal (spec §9). Reads only, unless --execute. Prints the proposal for review.
//
//   cd ops-runner
//   DATABASE_URL_POOLER=... npx tsx src/scripts/podcast-index/selectTracked.ts --resolve-pinned
//   DATABASE_URL_POOLER=... npx tsx src/scripts/podcast-index/selectTracked.ts
//
// Point it at PRODUCTION data only with credentials Ankit supplies for the run
// (read-only queries). Every run prints the volume estimate; --execute writes the
// realtime rows (services/podcastIndex applyRealtimeSet), refusing when the
// estimate exceeds the daily transcription budget (--usd-per-hour, default
// 0.336; --daily-budget, default 16).
import fs from "fs";
import path from "path";
import { callService } from "@/lib/services/callService";
import { parseFeed, type ParsedFeed } from "@/services/episodes";
import { applyRealtimeSet, countVotersByPodcast, listPodcastFeeds } from "@/services/podcastIndex";
import { PINNED_BACKFILL_SHOWS } from "../../podcastIndex/tracking/pinned";
import { hostFamilyFor, pollIntervalFor, STANDARD_SECONDS } from "../../podcastIndex/feeds/schedule";
import { fetchFeed } from "../../podcastIndex/feeds/fetchFeed";
import { estimateVolume, withinBudget } from "../../podcastIndex/tracking/volume";
import {
  bestChartPositions,
  parseAppleChart,
  proposeTrackedSet,
  type ProposalPodcast,
} from "../../podcastIndex/tracking/select";

const UA = "dLogosIndexer/1.0 (+https://dlogos.xyz/bot)";
const TOTAL = 100;
const DEMAND_SLOTS = 50;
const DEMAND_DAYS = 365;
// US podcast genre charts the 250-show watchlist was built from (minus fiction, kids, true crime).
const GENRES = [1324, 1489, 1321, 1303, 1318, 1512, 1304, 1545, 1533, 1487, 1301, 1309, 1502, 1314, 1511];

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}

async function resolvePinnedCandidates(): Promise<void> {
  for (const show of PINNED_BACKFILL_SHOWS) {
    const json = (await getJson(
      `https://itunes.apple.com/search?media=podcast&entity=podcast&limit=3&term=${encodeURIComponent(show.term)}`,
    )) as { results?: Array<{ collectionId: number; collectionName: string; artistName: string; feedUrl?: string }> };
    console.log(`\n${show.label}`);
    for (const r of json.results ?? []) {
      console.log(`  ${r.collectionId}  ${r.collectionName}  (${r.artistName})  ${r.feedUrl ?? "no feed"}`);
    }
  }
}

async function podcastsByItunes(ids: number[]): Promise<Map<number, ProposalPodcast>> {
  const out = new Map<number, ProposalPodcast>();
  const { data } = await callService(listPodcastFeeds, { itunesIds: ids });
  for (const r of data) {
    if (r.itunes_id !== null) out.set(r.itunes_id, { podcastId: r.podcast_id, name: r.name, feedUrl: r.feed_url });
  }
  return out;
}

/** Distinct voters per show over the demand window (a profile, or a signed-out email; emails never leave the database). */
async function demandRows(): Promise<Array<{ podcastId: string; voters: number }>> {
  const since = new Date(Date.now() - DEMAND_DAYS * 86_400_000).toISOString();
  const { data } = await callService(countVotersByPodcast, { since });
  return data.map((r) => ({ podcastId: r.podcast_id, voters: r.voters }));
}

async function podcastsById(ids: string[]): Promise<Map<string, ProposalPodcast>> {
  const out = new Map<string, ProposalPodcast>();
  const { data } = await callService(listPodcastFeeds, { podcastIds: ids });
  for (const r of data) out.set(r.podcast_id, { podcastId: r.podcast_id, name: r.name, feedUrl: r.feed_url });
  return out;
}

async function main(): Promise<void> {
  if (process.argv.includes("--resolve-pinned")) {
    await resolvePinnedCandidates();
    return;
  }

  const missing = PINNED_BACKFILL_SHOWS.filter((s) => s.itunesId === null);
  if (missing.length) throw new Error(`Pinned shows without a confirmed itunesId: ${missing.map((s) => s.label).join(", ")}`);
  const pinnedIds = PINNED_BACKFILL_SHOWS.map((s) => s.itunesId as number);
  const pinnedMap = await podcastsByItunes(pinnedIds);
  const pinned = pinnedIds.map((id, i) => {
    const p = pinnedMap.get(id);
    if (!p?.feedUrl) throw new Error(`Pinned show ${PINNED_BACKFILL_SHOWS[i].label} (${id}) is not in podcasts or has no feed`);
    return p;
  });

  const demandRaw = await demandRows();
  const demandPods = await podcastsById(demandRaw.map((d) => d.podcastId));
  const demand = demandRaw
    .filter((d) => demandPods.has(d.podcastId))
    .map((d) => ({ podcast: demandPods.get(d.podcastId) as ProposalPodcast, voters: d.voters }));

  const charts = [parseAppleChart(await getJson("https://itunes.apple.com/us/rss/toppodcasts/limit=200/json"))];
  for (const g of GENRES) {
    charts.push(parseAppleChart(await getJson(`https://itunes.apple.com/us/rss/toppodcasts/limit=200/genre=${g}/json`)));
  }
  const best = bestChartPositions(charts);
  const watchlist = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../../../scripts/episodes/video-watchlist.json"), "utf8"),
  ) as Array<{ apple_id: number | string }>;
  const watchIds = watchlist.map((w) => Number(w.apple_id)).filter((n) => Number.isInteger(n));
  const watchPods = await podcastsByItunes(watchIds);
  const chart = watchIds
    .filter((id) => watchPods.has(id))
    .map((id) => ({ podcast: watchPods.get(id) as ProposalPodcast, bestPosition: best.get(id) ?? Number.MAX_SAFE_INTEGER }));

  const result = proposeTrackedSet({ pinned, demand, chart, demandSlots: DEMAND_SLOTS, total: TOTAL });
  const voterById = new Map(demandRaw.map((d) => [d.podcastId, d.voters]));
  console.log("rank\treason\tvoters\tname\tfeed");
  for (const t of result.tracked) {
    console.log(`${t.rank}\t${t.reason}\t${voterById.get(t.podcastId) ?? 0}\t${t.name}\t${t.feedUrl}`);
  }
  if (result.skippedNoFeed.length) console.log(`\nSkipped (no feed): ${result.skippedNoFeed.join(", ")}`);

  const flag = (name: string, fallback: number) => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? Number(process.argv[i + 1]) : fallback;
  };
  const usdPerHour = flag("--usd-per-hour", 0.336);
  const dailyBudget = flag("--daily-budget", 16);
  const feeds: ParsedFeed[] = [];
  for (const t of result.tracked) {
    const fetched = await fetchFeed(t.feedUrl);
    if (fetched.kind !== "ok") {
      console.log(`  volume: ${t.name} feed unavailable (${fetched.kind === "failed" ? fetched.code : "304"}), counted as zero`);
      continue;
    }
    try {
      feeds.push(parseFeed(fetched.body));
    } catch {
      console.log(`  volume: ${t.name} feed unreadable, counted as zero`);
    }
  }
  const volume = estimateVolume(feeds, new Date());
  console.log(
    `\nVolume: ${volume.episodesPerDay.toFixed(1)} episodes/day, ${volume.audioHoursPerDay.toFixed(1)} audio hours/day ` +
      `(${volume.missingDurations} without a duration, counted as 1 h) = $${(volume.audioHoursPerDay * usdPerHour).toFixed(2)}/day at $${usdPerHour}/h`,
  );

  if (!process.argv.includes("--execute")) return;
  if (!withinBudget(volume.audioHoursPerDay, usdPerHour, dailyBudget)) {
    throw new Error(`Refusing to write: estimated spend exceeds the $${dailyBudget}/day budget. Trim the set or raise the budget with Ankit.`);
  }
  const { data: written } = await callService(applyRealtimeSet, {
    shows: result.tracked.map((t) => {
      const family = hostFamilyFor(t.feedUrl);
      return { podcastId: t.podcastId, rank: t.rank, reason: t.reason, feedUrl: t.feedUrl, hostFamily: family, pollIntervalS: pollIntervalFor("realtime", family, false) };
    }),
    standardPollIntervalS: STANDARD_SECONDS,
  });
  console.log(`\nDemoted ${written.demoted} realtime rows no longer in the set.`);
  console.log(`\nWrote ${result.tracked.length} realtime rows.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
