// The podcast page's reads after the gate return the bytes they returned on develop c5fd003dc
// (`_oracle/podcastPage.ts`): every demo show plus the live seed's show (`_liveSeed.ts`, with the episodes,
// highlights, pledges and saves the demo lacks), through demo mode's PGlite driver and through the live
// client (node-postgres over the wire, `_wire.ts`), so both drivers' value parsing is pinned.
//
// `current` is what the route runs today: its loaders, on the driver under test (demo mode for PGlite,
// the pooler URL for the wire). When a read moves into a bundle or a runner, point its entry at that and
// keep the oracle. A loader that degraded (logged a failure) fails the test. `asOf` (Spin and Swipe stamp
// the read's time) is the one field not compared.
// `node --import ./scripts/test-env.mjs --import tsx --test services/__tests__/pglite/podcastOracle.pglite.ts`
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, getDb, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import type { Episode } from "@/interfaces/episode";
import * as oracle from "./_oracle/podcastPage";
import { seedLiveDb, type SeedPairs } from "./_liveSeed";
import { installServerRender } from "./_render";
import { PODCAST_SECTION_MANIFEST } from "@/lib/podcast/sections";
import { serveOverTcp, type ServedPglite } from "./_wire";

type Driver = "pglite" | "wire";
type Show = { id: string; slug: string };
type Viewer = { label: string; profileId: string | null; email: string | null };
type Read = (...args: any[]) => Promise<any>;

let demo: Db;
let live: Db;
let served: ServedPglite;
let seed: SeedPairs;
let shows: Show[] = [];
let route: Record<string, Read>;
const realFetch = globalThis.fetch;

before(async () => {
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  demo = await getDemoDb();
  seed = await seedLiveDb(demo);
  await seedWhatThePodcastPageLacks(demo, seed);
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  live = connectLive(served.url);
  process.env.DATABASE_URL_POOLER = served.url;
  // Nothing leaves the machine: outside demo mode tweets and Reddit embeds are fetched, here always "not found".
  globalThis.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;

  installServerRender();
  route = require("@/app/(app)/podcasts/[slug]/_lib/loaders/bundles");

  // Every section and hero card shown on every show, so each bundle part is read and compared (a hidden
  // section's part reads nothing: `podcastBundles.pglite.ts` holds that).
  await showEverything(demo);
  const { rows } = (await demo.execute(sql`select id, slug from podcasts where slug is not null order by slug`)) as unknown as { rows: Show[] };
  shows = rows;
  assert.ok(shows.length > 5, "the demo has shows to compare");
  assert.ok(shows.some((s) => s.id === seed.rich.podcastId), "the live seed's show is one of them");
});

after(async () => {
  globalThis.fetch = realFetch;
  await (live as unknown as { $client: Pool }).$client.end();
  delete process.env.DEMO_MODE;
  await ((await getDb()) as unknown as { $client: Pool }).$client.end();
  await served.close();
});

/** A fixed uuid in this file's own range. */
const pid = (n: number) => `f1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const T = (day: number, hh = 10) => `2026-10-${String(day).padStart(2, "0")} ${String(hh).padStart(2, "0")}:00:00.123456+00`;

/**
 * On the live seed's show: episodes (a featured one with a breakdown, comments, likes, ratings and saves; a
 * processed one; an undated one; a ready one with no breakdown), a podcast-wide highlight link and a Reddit
 * post, the viewer's favourite, and pledges on a nominee, on the show itself and on the hidden pair.
 */
async function seedWhatThePodcastPageLacks(db: Db, s: SeedPairs) {
  const run = (q: ReturnType<typeof sql>) => db.execute(q);
  const show = s.rich.podcastId;
  const viewer = s.viewers[0].viewer.profileId!;
  const { rows: signers } = (await db.execute(
    sql`select distinct signer_id from nomination_signatures where podcast_id = ${show} and signer_id is not null order by signer_id limit 3`,
  )) as unknown as { rows: { signer_id: string }[] };
  const [a, b, c] = signers.map((r) => r.signer_id);

  await run(sql`insert into episodes (id, podcast_id, guid, slug, title, description, ai_summary, date_published, duration_seconds, audio_url, image_url, transcript_status, campaign_guest_profile_id, categories, tags, is_featured_on_pod) values
    (${pid(1)}, ${show}, 'g-featured', 'featured-one', 'Featured with Someone', 'About it', 'A summary', ${T(5)}, 3600, 'https://a.test/1.mp3', 'https://img.test/e1.png', 'ready', ${s.rich.nomineeProfileId}, array['ai'], array['x'], true),
    (${pid(2)}, ${show}, 'g-processed', 'processed-one', 'Processed', null, null, ${T(3)}, 1200, null, null, 'ready', null, null, null, false),
    (${pid(3)}, ${show}, 'g-undated', 'undated-one', 'Undated', null, null, null, null, null, null, 'none', null, array[''], array[''], false),
    (${pid(4)}, ${show}, 'g-ready', 'ready-one', 'Ready, no breakdown', null, null, ${T(4)}, 60, null, null, 'ready', null, null, null, false)`);
  await run(sql`insert into episode_takeaways (id, episode_id, text, tags, position, start_ms) values
    (${pid(10)}, ${pid(1)}, 'Second point', null, 1, null), (${pid(11)}, ${pid(1)}, 'First point', array['t'], 0, 1000), (${pid(12)}, ${pid(2)}, 'Only point', null, 0, 5)`);
  await run(sql`insert into episode_chapters (id, episode_id, title, start_ms, position) values (${pid(20)}, ${pid(1)}, 'Intro', 0, 0), (${pid(21)}, ${pid(1)}, 'Main', 60000, 1)`);
  await run(sql`insert into episode_claims (id, episode_id, claim, verdict, explanation, source_name, source_url, start_ms, position) values
    (${pid(30)}, ${pid(1)}, 'A claim', 'verified', 'Because', 'Src', 'https://src.test', 2000, 0), (${pid(31)}, ${pid(1)}, 'Another', 'disputed', 'Hmm', null, null, null, 1)`);
  await run(sql`insert into episode_comments (id, episode_id, profile_id, parent_comment_id, content, timestamp_ms, created_at) values
    (${pid(40)}, ${pid(1)}, ${a}, null, 'Great one', 1500, ${T(6)}), (${pid(41)}, ${pid(1)}, ${b}, ${pid(40)}, 'Agreed', null, ${T(7)}), (${pid(42)}, ${pid(1)}, ${viewer}, null, 'Mine', null, ${T(7, 11)})`);
  await run(sql`insert into episode_comment_likes (comment_id, profile_id) values (${pid(40)}, ${b}), (${pid(40)}, ${viewer}) on conflict do nothing`);
  await run(sql`insert into episode_ratings (id, episode_id, profile_id, stars, review, created_at) values
    (${pid(50)}, ${pid(1)}, ${a}, 4.5, 'Loved it', ${T(6)}), (${pid(51)}, ${pid(1)}, ${b}, 3, null, ${T(6, 11)}), (${pid(52)}, ${pid(1)}, ${c ?? viewer}, 5, 'Best', ${T(8)}) on conflict do nothing`);
  await run(sql`insert into episode_saves (profile_id, episode_id, kind) values (${viewer}, ${pid(1)}, 'favorite'), (${viewer}, ${pid(1)}, 'watchlist'), (${viewer}, ${pid(2)}, 'favorite'), (${a}, ${pid(1)}, 'favorite') on conflict do nothing`);
  await run(sql`insert into podcast_favorites (id, podcast_id, profile_id) values (${pid(60)}, ${show}, ${viewer}) on conflict do nothing`);
  await run(sql`insert into podcast_embedded_media (id, podcast_id, nominee_profile_id, asset_url, asset_type, status, show_on_nomination, show_on_podcast, "order", creator_id, created_at, updated_at) values
    (${pid(70)}, ${show}, null, 'https://example.com/podcast-read', 'link', 'approved', false, true, 0, ${a}, ${T(2)}, ${T(2)}),
    (${pid(71)}, ${show}, null, 'https://www.reddit.com/r/x/comments/1/a', 'media', 'approved', false, true, 1, null, ${T(3)}, ${T(3)})`);
  // Pledges: copies of a demo pledge on the live show's nominee, on the show itself (no nominee) and on the hidden pair.
  const { rows: backers } = (await db.execute(
    sql`select id from profiles where profile_type = 'user' and id not in (select backer_id from podcast_pledges where backer_id is not null) order by id limit 3`,
  )) as unknown as { rows: { id: string }[] };
  await run(sql`create temp table pledge_copy as select * from podcast_pledges order by id limit 1`);
  for (const [n, podcastId, nomineeId, backer] of [
    [80, show, s.rich.nomineeProfileId, backers[0].id],
    [81, show, null, backers[1].id],
    [82, s.hidden.podcastId, s.hidden.nomineeProfileId, backers[2].id],
  ] as const) {
    await run(sql`update pledge_copy set id = ${pid(n)}, podcast_id = ${podcastId}, nominee_profile_id = ${nomineeId}, backer_id = ${backer},
      stripe_session_id = null, stripe_payment_intent_id = null, immediate_payment_intent_id = null, conditional_payment_intent_id = null, stripe_setup_intent_id = null`);
    await run(sql`insert into podcast_pledges select * from pledge_copy`);
  }
  await run(sql`drop table pledge_copy`);
}

/** Every show's layout with every section shown and both hero cards on. */
async function showEverything(db: Db) {
  const sections = PODCAST_SECTION_MANIFEST.map((m, order) => ({ id: m.id, visible: true, order }));
  await db.execute(sql`update podcasts set page_config = jsonb_set(
    jsonb_set(coalesce(page_config, '{}'::jsonb), '{sections}', ${JSON.stringify(sections)}::jsonb),
    '{hero}', coalesce(page_config -> 'hero', '{}'::jsonb) || '{"show_topics_questions": true, "show_top_fans": true}'::jsonb)`);
}

/** The show's "You Might Also Like" picks (the sections bundle reads them from its layout). */
async function pickSimilar(db: Db, show: Show, slugs: string[]) {
  await db.execute(sql`update podcasts set page_config = jsonb_set(page_config, '{similar_pods}', ${JSON.stringify(slugs.map((slug) => ({ slug, name: slug })))}::jsonb) where id = ${show.id}`);
}

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

/** What the route runs today, on this driver: its loaders over `getDb()` (demo mode, or the pooler URL). A degraded read fails. */
async function current<T>(driver: Driver, run: () => Promise<T>): Promise<T> {
  if (driver === "pglite") process.env.DEMO_MODE = "1";
  else delete process.env.DEMO_MODE;
  const { log, error } = console;
  const failures: unknown[][] = [];
  console.log = () => undefined; // the loaders' timing lines
  console.error = (...args: unknown[]) => void failures.push(args);
  try {
    const value = await run();
    // react-tweet reports a tweet it could not find (every tweet here, outside demo mode); the card renders without it.
    const degraded = failures.map((f) => String(f[0])).filter((m) => !/^The tweet \d+ does not exist/.test(m));
    assert.deepEqual(degraded, [], "the route's read did not degrade");
    return value;
  } finally {
    console.log = log;
    console.error = error;
  }
}

const stamp = (key: string, value: unknown) => (key === "asOf" ? "<asOf>" : value);
const seen: string[] = [];

/** The same bytes (but `asOf`), or the first difference. */
function same(label: string, actual: unknown, expected: unknown) {
  const bytes = JSON.stringify(expected, stamp);
  assert.equal(JSON.stringify(actual, stamp), bytes, label);
  seen.push(bytes);
}

/** The board as `same`, but without P5's status badge: the frozen oracle predates it (`nominationBadge`, unit-tested on its own). */
function sameBoard(label: string, actual: unknown, expected: unknown) {
  const unbadged = (key: string, value: unknown) => (key === "badge" ? undefined : stamp(key, value));
  const bytes = JSON.stringify(expected, stamp);
  assert.equal(JSON.stringify(actual, unbadged), bytes, label);
  seen.push(bytes);
}

/** Every one of these was compared on real rows (a substring of the expected JSON seen at least once). */
function covered(name: string, needles: string[]) {
  for (const needle of needles) assert.ok(seen.some((json) => json.includes(needle)), `${name}: no comparison carried ${needle}`);
}

test("board, pledge line, fans and hero topics: the old reads on every show", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of shows) {
      const label = `${driver} ${s.slug}`;
      for (const count of [12, 24]) {
        sameBoard(`${label} board ${count}`, await current(driver, () => route.loadNominations(s.slug, count)), await oracle.readBoard(db, s.id, { count }));
      }
      same(`${label} pledge summary`, await current(driver, () => route.loadPledgeSummary(s.slug)), await oracle.readPledgeSummary(db, s.id));
      same(`${label} pledge summary (live)`, await current(driver, () => route.loadLivePledgeSummary(s.slug)), { summary: await oracle.readPledgeSummary(db, s.id) });
      same(`${label} top fans`, await current(driver, () => route.loadTopFans(s.slug)), await oracle.readTopFans(db, s.id));
      same(`${label} hero topics`, await current(driver, () => route.loadHeroTopics(s.slug)), await oracle.readHeroTopics(db, s.id));
    }
  }
  covered("board", ["\"votes\":[{\"voter_id\"", "\"pledge_total_cents\":", "\"boost_total_cents\":", "\"voter\":null", "\"status\":\"accepted\"", "\"totalAmountCents\":", "\"points\":", "\"upvotes\":"]);
});

test("episodes: the featured one and its five reads, the latest page and the processed guids, on every show", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of shows) {
      const label = `${driver} ${s.slug}`;
      const featured: Episode[] = await oracle.readFeaturedEpisodes(db, s.id);
      same(`${label} featured`, await current(driver, () => route.loadFeaturedEpisodes(s.slug)), featured);
      for (const episode of featured) {
        const old = await oracle.readFeaturedEpisode(db, s.id, { episode });
        const reads = await current(driver, () => route.loadFeaturedReads(s.slug, episode.id));
        same(`${label} ${episode.slug} stats`, reads.stats, old.stats);
        same(`${label} ${episode.slug} ratings`, reads.ratings, old.ratings);
        same(`${label} ${episode.slug} guest`, reads.campaignGuest, old.campaignGuest);
        same(`${label} ${episode.slug} breakdown`, reads.breakdown, old.breakdown);
        same(`${label} ${episode.slug} comments`, reads.comments, old.comments);
      }
      same(`${label} latest`, await current(driver, () => route.loadLatestEpisodes(s.slug)), await oracle.readLatestEpisodes(db, s.id, { limit: 12 }));
      same(`${label} processed`, await current(driver, () => route.loadProcessedGuids(s.slug)), await oracle.readProcessedGuids(db, s.id));
    }
  }
  covered("episodes", ["\"is_featured_on_pod\":true", "\"favorites\":2", "\"reviews\":[{", "\"slug\":", "\"takeaways\":[{", "\"claims\":[{", "\"likes_count\":2", "\"ago\":", "\"has_breakdown\":true", "\"has_breakdown\":false", "\"hasMore\":false", "\"g-processed\""]);
});

test("Highlights, Topics & Questions, similar cards: the old first pages on every show", async () => {
  const slugs = [...shows.map((s) => s.slug), "no-such-show-000"];
  for (const [driver, db] of drivers()) {
    for (const s of shows) {
      const label = `${driver} ${s.slug}`;
      same(`${label} highlights`, await current(driver, () => route.loadHighlights(s.slug)), await oracle.readHighlights(db, s.id));
      // `speakerNames` (every topic speaker's on the show, for a viewer's own rows) is new: it holds every one `names` holds.
      const { speakerNames, ...topics } = await current(driver, () => route.loadTopics(s.slug));
      same(`${label} topics`, topics, await oracle.readTopicsDefault(db, s.id));
      for (const [handle, name] of Object.entries(topics.names)) assert.equal(speakerNames[handle], name, `${label} speaker ${handle}`);
      for (const list of [slugs.slice(0, 3), slugs, []]) {
        await pickSimilar(demo, s, list);
        same(`${label} similar ${list.length}`, await current(driver, () => route.loadSimilarFacts(s.slug)), await oracle.readSimilar(db, s.id, { slugs: list }));
      }
    }
  }
  covered("sections", ["\"time_ago\":", "\"submitter\":{", "\"https://example.com/podcast-read\"", "\"reddit\":{\"https://www.reddit.com/r/x/comments/1/a\":{}}", "\"totals\":{\"all\":", "\"names\":{\"", "\"nominations\":", "\"votes\":0"]);
});

test("Spin and Swipe: the old scope and deck on every show", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of shows) {
      const play = await current(driver, () => route.loadPlay(s.slug));
      same(`${driver} ${s.slug} spin`, play.spin, await oracle.readSpinScope(db, s.id));
      same(`${driver} ${s.slug} swipe`, play.swipe, await oracle.readSwipeDeck(db, s.id));
    }
  }
  covered("play", ["\"lock\":\"show\"", "\"cards\":[{", "\"candidates\":[", "\"rooms\":[{", "\"votes7d\":"]);
});

test("live counts and activity: the old reads on every show", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of shows) {
      same(`${driver} ${s.slug} counts`, await current(driver, () => route.loadHeroStats(s.slug)), await oracle.readLiveCounts(db, s.id));
      same(`${driver} ${s.slug} activity`, await current(driver, () => route.loadPodcastActivity(s.slug)), await oracle.readActivity(db, s.id));
    }
  }
  covered("live", ["\"guestNominations\":", "\"questionsCovered\":", "\"actor\":{", "\"type\":\"vote\""]);
});

test("viewer reads: the old answers for every show and viewer", async () => {
  for (const [driver, db] of drivers()) {
    for (const s of shows) {
      const { rows } = (await db.execute(
        sql`select signer_id, email from nomination_signatures where podcast_id = ${s.id} and signer_id is not null and email is not null order by created_at, id limit 1`,
      )) as unknown as { rows: { signer_id: string; email: string }[] };
      const viewers: Viewer[] = [
        { label: "signed-out", profileId: null, email: null },
        ...rows.flatMap((r) => [
          { label: "signer", profileId: r.signer_id, email: r.email },
          { label: "address only", profileId: null, email: r.email.toUpperCase() },
        ]),
        ...seed.viewers.map((v) => v.viewer),
      ];
      const episodeIds = [...(await oracle.readFeaturedEpisodes(db, s.id)).map((e) => e.id), ...(await oracle.readLatestEpisodes(db, s.id, { limit: 12 })).episodes.map((e) => e.id as string)];
      for (const v of viewers) {
        const label = `${driver} ${s.slug} ${v.label}`;
        const favorite = await oracle.readViewerFavorite(db, s.id, v);
        const voted = await oracle.readViewerNominees(db, s.id, v);
        const saves = await oracle.readViewerEpisodeFavorites(db, s.id, { profileId: v.profileId, episodeIds });
        const mine = await current(driver, () => route.loadPodcastViewer(s.slug, v.profileId, v.email));
        same(`${label} favorite`, mine.favorite, favorite);
        // Both reads are unordered sets (a distinct select): compared as sets.
        same(`${label} voted`, [...mine.voted].sort(), [...voted].sort());
        // The bundle reads every episode of the show the viewer favourited; each card asks for its own id.
        same(`${label} episode saves`, mine.favoriteEpisodes.filter((id: string) => episodeIds.includes(id)).sort(), [...saves].sort());
        answered.favorite ||= favorite;
        answered.voted ||= voted.length > 0 && v.profileId === null;
        answered.saves ||= saves.length > 1;
      }
    }
  }
  assert.deepEqual(answered, { favorite: true, voted: true, saves: true }, "a favourite, an address-only vote and two episode saves were compared");
});
const answered = { favorite: false, voted: false, saves: false };
