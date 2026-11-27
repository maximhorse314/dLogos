// The episode reads as builders (`services/episodes/pageColumns.ts`) and the episode page's bundles
// (`pageBundle.ts`) return the bytes the reads before them returned (`_oracle/episodes.ts`, frozen on
// 2026-10-21): through demo mode's PGlite driver and through the live client (node-postgres over the
// wire, `_wire.ts`), so both drivers' value parsing is pinned. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import {
  getCampaignGuest,
  getEpisodeBreakdown,
  getEpisodeCounts,
  getEpisodeLive,
  getEpisodePageContent,
  getEpisodePageOnward,
  getEpisodeRatings,
  getEpisodeViewer,
  getViewerEpisode,
  listEpisodeComments,
  listEpisodeFollowUps,
  listMoreEpisodes,
  listViewerFavoriteEpisodes,
  listViewerLikedComments,
} from "@/services/episodes";
import { oneRow } from "@/db/bundle";
import { episodeFollowUpsColumn } from "@/services/episodes/pageColumns";
import * as old from "./_oracle/episodes";
import { oneOffer } from "./_offerOracle";
import { serveOverTcp } from "./_wire";
import { seedEpisodeEngagement, type EpisodeSeed } from "./_episodeSeed";

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let seed: EpisodeSeed;
/** Every profile, so each read is compared for people with and without rows. */
let people: string[] = [];
/** Every show with an episode or a nominee, so the lists are compared on more than one show. */
let shows: string[] = [];

before(async () => {
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "episode-bundles-test";
  demo = await getDemoDb();
  seed = await seedEpisodeEngagement(demo);
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  const rows = (q: ReturnType<typeof sql>) => demo.execute(q).then((r) => (r as unknown as { rows: Record<string, string>[] }).rows);
  people = (await rows(sql`select id from profiles order by id`)).map((r) => r.id);
  shows = (await rows(sql`select distinct podcast_id as id from nomination_signatures union select podcast_id from episodes order by 1`)).map((r) => r.id);
  // A bio for every nominee, long enough to cut, so the pitch is compared.
  await demo.execute(sql`update profiles set bio = repeat('A pitch. ', 30) where id in (select nominee_profile_id from nomination_signatures)`);
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

const seen: string[] = [];
/** The same bytes, or the first difference. */
function same(label: string, actual: unknown, expected: unknown) {
  const bytes = JSON.stringify(expected);
  assert.equal(JSON.stringify(actual), bytes, label);
  seen.push(bytes);
}
/** Every one of these was compared on real rows. */
function covered(name: string, needles: string[]) {
  for (const needle of needles) assert.ok(seen.some((json) => json.includes(needle)), `${name}: no comparison carried ${needle}`);
}

test("the episode's reads by id: each runner returns the old bytes, on both drivers", async () => {
  const episodes = [seed.episodeId, randomUUID()];
  for (const [driver, db] of drivers()) {
    for (const episodeId of episodes) {
      same(`${driver} ratings ${episodeId}`, await getEpisodeRatings(db, { episodeId }), await old.getEpisodeRatings(demo, { episodeId }));
      same(`${driver} breakdown ${episodeId}`, await getEpisodeBreakdown(db, { episodeId }), await old.getEpisodeBreakdown(demo, { episodeId }));
      same(`${driver} comments ${episodeId}`, await listEpisodeComments(db, { episodeId }), await old.listEpisodeComments(demo, { episodeId }));
      same(`${driver} counts ${episodeId}`, await getEpisodeCounts(db, { episodeId }), await old.getEpisodeCounts(demo, { episodeId }));
      for (const profileId of [...people, null]) {
        same(`${driver} viewer ${profileId}`, await getViewerEpisode(db, { profileId, episodeId }), await old.getViewerEpisode(demo, { profileId, episodeId }));
      }
    }
    for (const profileId of [...people, null, randomUUID()]) {
      same(`${driver} guest ${profileId}`, await getCampaignGuest(db, { profileId }), await old.getCampaignGuest(demo, { profileId }));
    }
  }
  covered("by id", ["\"Carmack at his best.\"", "\"likes_count\":2", "\"rating\":4.5", "\"average\":4", "\"favorites\":2", "\"watchlist\":true", "\"myRating\":{\"stars\":4.5", "\"tags\":[", "\"verdict\":\"", "Long\\nbut worth it"]);
});

test("the show's lists: more episodes and follow-ups return the old bytes on every show, both drivers", async () => {
  for (const [driver, db] of drivers()) {
    for (const podcastId of shows) {
      for (const episodeId of [seed.episodeId, randomUUID()]) {
        same(`${driver} more ${podcastId} ${episodeId}`, await listMoreEpisodes(db, { podcastId, episodeId }), await old.listMoreEpisodes(demo, { podcastId, episodeId }));
      }
      for (const campaignGuestProfileId of [null, ...people.slice(0, 6)]) {
        same(
          `${driver} follow-ups ${podcastId} ${campaignGuestProfileId}`,
          await listEpisodeFollowUps(db, { podcastId, campaignGuestProfileId }),
          await old.listEpisodeFollowUps(demo, { podcastId, campaignGuestProfileId }),
        );
      }
    }
  }
  covered("lists", ["\"slug\":\"seed-hour\"", "\"duration_seconds\":61", "\"pitch\":\"A pitch.", "\"votes\":"]);
});

test("the follow-ups part ranks the show once: one aggregate of its signatures, the bios off the ranking's own join", () => {
  const text = demo.select({ followUps: sql`${episodeFollowUpsColumn(demo, randomUUID())}`.as("followUps") }).from(oneRow).toSQL().sql;
  // Before 2026-10-22: two (the ranking, then the same ranking again for the bios' ids).
  assert.equal(text.match(/from "nomination_signatures"/g)?.length, 1, text);
});

test("the viewer's hearts: by ids, the old lists, both drivers", async () => {
  const commentIds = (await old.listEpisodeComments(demo, { episodeId: seed.episodeId })).map((c) => c.id);
  const more = await old.listMoreEpisodes(demo, { podcastId: seed.podcastId, episodeId: seed.episodeId });
  const episodeIds = [seed.episodeId, ...more.map((e) => e.id)];
  for (const [driver, db] of drivers()) {
    for (const profileId of [...people, null]) {
      same(`${driver} liked ${profileId}`, await listViewerLikedComments(db, { profileId, commentIds }), await old.listViewerLikedComments(demo, { profileId, commentIds }));
      same(`${driver} favorites ${profileId}`, await listViewerFavoriteEpisodes(db, { profileId, episodeIds }), await old.listViewerFavoriteEpisodes(demo, { profileId, episodeIds }));
    }
  }
  covered("hearts", ["00000000-0000-4000-8000-00000000c001"]);
});

test("the page's bundles by slugs: each part is the old read's bytes; an unknown pair reads empty", async () => {
  const pair = { podcastSlug: seed.podcastSlug, episodeSlug: seed.episodeSlug };
  const ids = { podcastId: seed.podcastId, episodeId: seed.episodeId };
  const [gate] = (
    (await demo.execute(sql`select campaign_guest_profile_id from episodes where id = ${seed.episodeId}`)) as unknown as { rows: { campaign_guest_profile_id: string | null }[] }
  ).rows;
  const guestId = gate.campaign_guest_profile_id;
  const latestIds = (
    (await demo.execute(sql`select id from episodes where podcast_id = ${seed.podcastId} order by date_published desc nulls last, id limit 12`)) as unknown as { rows: { id: string }[] }
  ).rows.map((r) => r.id);
  for (const [driver, db] of drivers()) {
    same(`${driver} content`, await getEpisodePageContent(db, pair), {
      breakdown: await old.getEpisodeBreakdown(demo, ids),
      ratings: await old.getEpisodeRatings(demo, ids),
      comments: await old.listEpisodeComments(demo, ids),
      campaignGuest: await old.getCampaignGuest(demo, { profileId: guestId }),
    });
    const followUps = await old.listEpisodeFollowUps(demo, { podcastId: seed.podcastId, campaignGuestProfileId: guestId });
    const followUpOffers: Record<string, unknown> = {};
    for (const fu of followUps) followUpOffers[fu.profileSlug] = await oneOffer(demo, { podcastSlug: seed.podcastSlug, nomineeSlug: fu.profileSlug });
    same(`${driver} onward`, await getEpisodePageOnward(db, pair), {
      followUps,
      moreEpisodes: await old.listMoreEpisodes(demo, ids),
      // Each follow-up's pledge offer, in the same statement: the one-pair reads' answer.
      followUpOffers,
    });
    same(`${driver} live`, await getEpisodeLive(db, pair), await old.getEpisodeCounts(demo, ids));
    for (const profileId of people) {
      const comments = await old.listEpisodeComments(demo, ids);
      const viewer = await getEpisodeViewer(db, { ...pair, profileId });
      same(`${driver} viewer bundle ${profileId}`, viewer, {
        state: await old.getViewerEpisode(demo, { profileId, episodeId: seed.episodeId }),
        favoriteEpisodeIds: viewer.favoriteEpisodeIds,
        likedCommentIds: viewer.likedCommentIds,
        comments,
      });
      // The hearts: as a set, the old reads over the ids the page renders.
      assert.deepEqual(
        [...viewer.favoriteEpisodeIds].sort(),
        (await old.listViewerFavoriteEpisodes(demo, { profileId, episodeIds: latestIds })).sort(),
        `${driver} viewer favorites ${profileId}`,
      );
      assert.deepEqual(
        [...viewer.likedCommentIds].sort(),
        (await old.listViewerLikedComments(demo, { profileId, commentIds: comments.map((c) => c.id) })).sort(),
        `${driver} viewer likes ${profileId}`,
      );
    }
    for (const unknown of [
      { podcastSlug: seed.podcastSlug, episodeSlug: "nope-000000" },
      { podcastSlug: "nope-000000", episodeSlug: seed.episodeSlug },
    ]) {
      const none = randomUUID();
      same(`${driver} content ${unknown.podcastSlug}/${unknown.episodeSlug}`, await getEpisodePageContent(db, unknown), {
        breakdown: await old.getEpisodeBreakdown(demo, { episodeId: none }),
        ratings: await old.getEpisodeRatings(demo, { episodeId: none }),
        comments: [],
        campaignGuest: null,
      });
      same(`${driver} live ${unknown.podcastSlug}/${unknown.episodeSlug}`, await getEpisodeLive(db, unknown), await old.getEpisodeCounts(demo, { episodeId: none }));
    }
  }
  // The viewer's favorite on another episode of the show, and their like on the thread, came through.
  covered("bundles", ["\"favoriteEpisodeIds\":[\"", "\"likedCommentIds\":[\""]);
});
