// A SHOW NEVER SYNCED WHOSE LIVE FEED IS DEAD, on the podcast page. Production (`main`, 2026-10-22):
// 4 of 6 sampled podcast pages (hackers podcast, The Cricket and Seagull Fireside Chat, Vacaville church
// of Christ - Sermons, IMR: Extras: HawaiiVog) showed "Latest Episodes couldn't load." on every visit:
// each has a feed URL and no synced episode, its feed no longer answers RSS, the episodes route answers
// 500 "Failed to fetch episodes from RSS feed", and main's loader throws on it. Here the page's episodes
// statement lists such a show from its live feed (`toRssEpisodesPage`); a feed that answers an error, a
// page that is not RSS, or nothing at all lists no episodes: the show's own state, not a failed read. So
// the episodes read is not held as a failure (a held failure keeps the page from being saved and
// fetches the dead feed again on every visit), and Latest Episodes draws no section, as for any show
// with no episodes. The "More" read past the first page answers the same way. A feed that never answers
// costs the page at most its ~2 s cap (`PAGE_FEED_TIMEOUT_MS`), not the sync's 10 s. A live feed still
// lists its episodes. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { podcasts } from "@/db/schema";
import { getPodcastEpisodes } from "@/services/podcasts";
import { installServerRender } from "./_render";

const RSS = `<?xml version="1.0"?><rss><channel><title>Feed</title>
<item><guid>l1</guid><title>Live one</title></item><item><guid>l2</guid><title>Live two</title></item>
</channel></rss>`;

/** Each feed's answer, by URL. */
const FEEDS: Record<string, (signal?: AbortSignal | null) => Promise<Response>> = {
  "https://feed.test/gone": async () => new Response("Not Found", { status: 404 }),
  "https://feed.test/html": async () => new Response("<html><body>This domain is for sale</body></html>", { status: 200 }),
  "https://feed.test/down": async () => {
    throw new TypeError("fetch failed");
  },
  // Connects and never answers, until the caller gives up.
  "https://feed.test/hang": (signal) => new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason))),
  "https://feed.test/live": async () => new Response(RSS, { status: 200 }),
};
const DEAD = ["gone", "html", "down", "hang"];

let realFetch: typeof fetch;
let loaders: typeof import("@/app/(app)/podcasts/[slug]/_lib/loaders/bundles");
let more: typeof import("@/app/(app)/podcasts/[slug]/_lib/loaders/episodes");
const slugOf: Record<string, string> = {};
const idOf: Record<string, string> = {};
/** What the loaders logged as an error (a held failure logs "[podcast] episodes failed; held for seconds"). */
const logged: string[] = [];
const realError = console.error;
const realLog = console.log;

before(async () => {
  process.env.DEMO_MODE = "1";
  realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const answer = FEEDS[url];
    if (!answer) throw new Error(`unexpected fetch: ${url}`);
    return answer(init?.signal);
  }) as typeof fetch;
  console.log = () => undefined; // the loaders' per-statement timings
  console.error = (...args: unknown[]) => {
    logged.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  };
  const db = await getDemoDb();
  for (const url of Object.keys(FEEDS)) {
    const name = url.split("/").pop()!;
    const slug = `dead-feed-${name}-${Date.now().toString(36)}`;
    // The production shows' shape: a feed URL, no synced episode, the default layout (Latest Episodes shown).
    const [row] = await db.insert(podcasts).values({ name: `Show ${name}`, slug, feedUrl: url }).returning({ id: podcasts.id });
    slugOf[name] = slug;
    idOf[name] = row.id;
  }
  installServerRender();
  loaders = require("@/app/(app)/podcasts/[slug]/_lib/loaders/bundles");
  more = require("@/app/(app)/podcasts/[slug]/_lib/loaders/episodes");
});

const heldFailures = () => logged.filter((line) => /episodes (failed|degraded)/.test(line));

after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  console.log = realLog;
});

test("the shape: each show's episodes statement finds no synced episode and hands its feed to the live-feed listing", async () => {
  const db = await getDemoDb();
  for (const [name, slug] of Object.entries(slugOf)) {
    const { latest, featured } = await getPodcastEpisodes(db, { podcastSlug: slug, latestLimit: 12, processedLimit: 6 });
    assert.ok(latest, `${name}: the default layout reads Latest Episodes`);
    assert.equal(Number(latest.rss_total), 0, `${name}: no synced episode`);
    assert.equal(latest.rss_feed, `https://feed.test/${name}`, `${name}: its feed`);
    assert.deepEqual(featured, [], `${name}: no Featured Episode`);
  }
});

test("a dead feed (an error, not RSS, no answer, no answer ever) lists no episodes and holds no failure, first read and \"More\" alike; a live feed lists its episodes", async () => {
  for (const name of DEAD) {
    logged.length = 0;
    const started = Date.now();
    assert.deepEqual(await loaders.loadLatestEpisodes(slugOf[name]), { episodes: [], hasMore: false }, `${name}: no episodes`);
    const ms = Date.now() - started;
    // The cap is ~2 s; before it, a hanging feed held the read for the sync's 10 s.
    assert.ok(ms < 4_000, `${name}: the first read answered in ${ms} ms`);
    assert.deepEqual(await loaders.loadFeaturedEpisodes(slugOf[name]), [], `${name}: no Featured Episode`);
    assert.deepEqual(await more.loadEpisodes(idOf[name], slugOf[name], 24), { episodes: [], hasMore: false }, `${name}: "More" lists none`);
    assert.deepEqual(heldFailures(), [], `${name}: the episodes reads are the show's answer, not a failure held for seconds`);
  }
  logged.length = 0;
  const live = await loaders.loadLatestEpisodes(slugOf.live);
  assert.deepEqual(live.episodes.map((e) => e.title), ["Live one", "Live two"]);
  assert.deepEqual((await more.loadEpisodes(idOf.live, slugOf.live, 24)).episodes.map((e) => e.title), ["Live one", "Live two"]);
  assert.deepEqual(logged, []);
});
