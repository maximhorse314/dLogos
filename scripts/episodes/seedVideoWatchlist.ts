/**
 * Seeds the episode-video watch set onto `podcasts`.
 *
 * The watchlist is a measured artifact, not a query: each row is a US-charting
 * show whose recent episodes were verified to exist as full videos on YouTube
 * and whose format was classified as dialogue. See video-watchlist.json.
 *
 * MATCHING IS DELIBERATELY STRICT. itunes_id is an exact key and is tried first.
 * The Elasticsearch fallback exists because our catalog is millions of rows and
 * a top-250 show is certainly in it under a slightly different id — but a search
 * hit is only ACCEPTED when the feed url matches exactly or the normalised name
 * matches exactly. Anything else is reported as needs-review rather than
 * written, because attaching a watch flag (and later, someone's clips) to the
 * wrong show is worse than leaving a row unmatched.
 *
 *   npx tsx scripts/episodes/seedVideoWatchlist.ts           # dry run
 *   npx tsx scripts/episodes/seedVideoWatchlist.ts --apply   # write
 */
import fs from "fs";
import path from "path";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getDb } from "@/db/client";
import { searchPodcasts } from "@/services/search";

interface WatchRow {
  apple_id: number;
  name: string;
  youtube_channel_url: string | null;
  kind: string;
  yt_coverage: string;
  rss_url: string | null;
}

type Outcome = "itunes" | "feed" | "name" | "needs-review" | "not-found";

const APPLY = process.argv.includes("--apply");

/** Loose enough to survive punctuation drift, strict enough to refuse a different show. */
function normaliseName(v: string): string {
  return v
    .toLowerCase()
    .replace(/[‘’“”]/g, "'")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normaliseFeed(v: string | null | undefined): string {
  return (v || "").trim().replace(/\/+$/, "").toLowerCase();
}

async function main() {
  const file = path.join(__dirname, "video-watchlist.json");
  const rows: WatchRow[] = JSON.parse(fs.readFileSync(file, "utf8"));
  const supabase = createBackendServiceRoleClient();

  const host = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^https?:\/\//, "");
  console.log(`watchlist rows : ${rows.length}`);
  console.log(`target database: ${host}`);
  console.log(`mode           : ${APPLY ? "APPLY (writes)" : "DRY RUN (no writes)"}\n`);

  const results: Record<Outcome, WatchRow[]> = {
    itunes: [], feed: [], name: [], "needs-review": [], "not-found": [],
  };
  const updates: { id: string; row: WatchRow }[] = [];

  for (const row of rows) {
    // 1. Exact key.
    const { data: byItunes } = await supabase
      .from("podcasts")
      .select("id, name, feed_url")
      .eq("itunes_id", row.apple_id)
      .limit(1);

    if (byItunes && byItunes.length) {
      results.itunes.push(row);
      updates.push({ id: byItunes[0].id, row });
      continue;
    }

    // 2. Elasticsearch fallback — a candidate list, never an answer on its own.
    let candidates: { id: string; name: string; feed_url?: string | null }[] = [];
    try {
      const es = await searchPodcasts(await getDb(), { query: row.name, limit: 10 });
      candidates = (es?.podcasts || []).map((p: any) => ({
        id: p.id, name: p.name, feed_url: p.feed_url || p.rss_url,
      }));
    } catch (err) {
      console.warn(`  ES search failed for "${row.name}": ${(err as Error).message}`);
    }

    const wantFeed = normaliseFeed(row.rss_url);
    const byFeed = wantFeed
      ? candidates.find((c) => normaliseFeed(c.feed_url) === wantFeed)
      : undefined;
    if (byFeed) {
      results.feed.push(row);
      updates.push({ id: byFeed.id, row });
      continue;
    }

    const wantName = normaliseName(row.name);
    const byName = candidates.filter((c) => normaliseName(c.name) === wantName);
    if (byName.length === 1) {
      results.name.push(row);
      updates.push({ id: byName[0].id, row });
      continue;
    }

    if (candidates.length) results["needs-review"].push(row);
    else results["not-found"].push(row);
  }

  if (APPLY) {
    let written = 0;
    const missed: string[] = [];
    for (const { id, row } of updates) {
      // `.select()` so the write REPORTS WHAT IT HIT. The Elasticsearch fallback
      // hands back an id from the search index, and an index can be out of sync
      // with the table it describes — a stale id makes this update match zero
      // rows and return no error at all, which would otherwise be counted as a
      // successful seed. Anything that wrote nothing is surfaced, not assumed.
      const { data, error } = await supabase
        .from("podcasts")
        .update({ youtube_channel_url: row.youtube_channel_url })
        .eq("id", id)
        .select("id, feed_url");

      if (error) {
        console.error(`  write failed for ${row.name}: ${error.message}`);
        continue;
      }
      if (!data?.length) {
        missed.push(row.name);
        continue;
      }
      // Add to the watch list without demoting a show the index already tracks
      // in its realtime tier, then mark it for video resolution either way.
      const feedUrl = (data[0].feed_url as string | null) ?? row.rss_url;
      const { error: insertErr } = await supabase.from("podcast_tracking").upsert(
        { podcast_id: id, tier: "standard", reason: "video", resolve_video: true, feed_url: feedUrl, poll_interval_s: 21600 },
        { onConflict: "podcast_id", ignoreDuplicates: true },
      );
      const { error: flagErr } = await supabase.from("podcast_tracking").update({ resolve_video: true }).eq("podcast_id", id);
      if (insertErr || flagErr) console.error(`  watch-list write failed for ${row.name}: ${(insertErr ?? flagErr)!.message}`);
      else written++;
    }
    console.log(`wrote ${written}/${updates.length} rows`);
    if (missed.length) {
      console.log("\nmatched but wrote NOTHING (id not present in this database — stale search index?):");
      for (const name of missed) console.log(`  - ${name}`);
    }
    console.log("");
  }

  console.log(`matched on itunes_id      : ${results.itunes.length}`);
  console.log(`matched on feed url (ES)  : ${results.feed.length}`);
  console.log(`matched on exact name (ES): ${results.name.length}`);
  console.log(`needs review (ambiguous)  : ${results["needs-review"].length}`);
  console.log(`not found at all          : ${results["not-found"].length}`);
  console.log(`\nTOTAL MATCHED: ${updates.length}/${rows.length}`);

  for (const key of ["needs-review", "not-found"] as Outcome[]) {
    if (!results[key].length) continue;
    console.log(`\n${key}:`);
    for (const r of results[key]) console.log(`  - ${r.name}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
