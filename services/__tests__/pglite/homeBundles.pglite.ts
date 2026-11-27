// BYTE PARITY for the /home dashboard's new data path. For Maya (the demo's own fan), the rich fan and the
// empty fan (`_homeFixture.ts`):
// - the dashboard the regions render (`app/(app)/home/_lib/model.ts`: the board model, its updates, the
//   suggestions, from the bundles in `services/dashboard`) equals what `loadDashboard` returned on develop
//   (`_oracle/dashboard.ts`, frozen), byte for byte, `cardActivityAsOf` aside, through both drivers (demo
//   mode's PGlite, and the live client over the wire, `_wire.ts`), and once more through the page's own
//   per-request entries (`boardModel`, `suggestionsModel`: `cache()`, the loaders); ONE intended difference: the updates panel matches a row to a campaign
//   by the nomination's ids, not by the nominee's X handle against the page URL's slug segment (which
//   matched only nominees whose slug is their bare handle), so the new updates are a superset;
// - every runner the branch turned into a builder answers what its frozen copy did (`_oracle/homeRunners.ts`).
// Demo mode's PGlite, so the loaders' `getDb()` is this process's seeded database. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import type { ServerIdentity } from "@/utils/serverIdentity";
import { listNominationFavorites } from "@/services/favorites";
import { listRecommendedNominations, listSiteActivity } from "@/services/discovery";
import { getViewerAccount, viewerAccountQuery } from "@/services/profiles";
import { listPaidBoosts } from "@/services/boosts";
import { listViewerVotes } from "@/services/votes";
import { favoritePairs, getHomeBoard, getHomeSuggestions, getTrendingWithActivity, HOME_SUGGESTION_SHOWS, HOME_SUGGESTIONS } from "@/services/dashboard";
import { nominationActivityKey } from "@/lib/nomination/activityTypes";
import { updatesForCampaigns } from "@/app/(app)/home/_components/dashboard/lib/fanDataLogic";
import { toTrendingDeck } from "@/app/_shared/lib/trending";
import { oracleDashboard, type DashboardData } from "./_oracle/dashboard";
import * as frozen from "./_oracle/homeRunners";
import { listViewerVotes as frozenViewerVotes } from "./_oracle/votesViewer";
import { seedHomeFans, type HomeFan } from "./_homeFixture";
import { installServerRender } from "./_render";
import { serveOverTcp } from "./_wire";
import { oneOffer } from "./_offerOracle";

process.env.DEMO_MODE = "1";

type Model = typeof import("@/app/(app)/home/_lib/model");
type Loaders = typeof import("@/app/(app)/home/_lib/loaders");

let db: Db;
let live: Db;
let stop: () => Promise<void>;
let fans: { maya: HomeFan; rich: HomeFan; empty: HomeFan };
let model: Model;
let loaders: Loaders;

before(async () => {
  db = await getDemoDb();
  fans = await seedHomeFans(db);
  const served = await serveOverTcp((db as unknown as { $client: PGlite }).$client);
  live = connectLive(served.url);
  stop = () => served.close();
  installServerRender();
  // Loaded after the stand-ins (`next/cache`, React's `cache`), so the loaders see them.
  model = require("@/app/(app)/home/_lib/model");
  loaders = require("@/app/(app)/home/_lib/loaders");
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

const drivers = (): Array<[string, Db]> => [
  ["pglite", db],
  ["node-postgres", live],
];

const identityOf = (fan: HomeFan): ServerIdentity => ({ profile_id: fan.profileId, email: fan.email, x_handle: null });

/** The dashboard from the bundles on `on`, through the regions' pure answers, in the oracle's shape (the cards' tickers: the board's, then the band's). */
async function fromBundles(on: Db, fan: HomeFan, now: number): Promise<DashboardData> {
  const board = model.toBoardModel(await getHomeBoard(on, { profileId: fan.profileId, email: fan.email }));
  const feed = await listSiteActivity(on, { limit: 100 });
  const bundle = await getHomeSuggestions(on, { profileId: fan.profileId });
  const trending = model.needsTrending(bundle.personalized)
    ? toTrendingDeck(await getTrendingWithActivity(on, { limit: loaders.TRENDING.limit, recentDays: loaders.TRENDING.days }))
    : { deck: [], tickers: {}, offers: {} };
  const band = model.toSuggestionsModel(board.campaigns, bundle, trending);
  return {
    firstName: board.firstName,
    campaigns: board.campaigns,
    updates: updatesForCampaigns(feed.rows.map(loaders.toUpdateInput), board.campaigns, now),
    episodes: board.episodes,
    suggestions: band.suggestions,
    cardActivity: { ...board.activity, ...band.activity },
    cardActivityAsOf: new Date(now).toISOString(),
    isDemo: board.campaigns.length === 0,
  };
}

/** The dashboard as the page's per-request entries answer it (demo mode's database). */
async function current(fan: HomeFan): Promise<DashboardData> {
  const [board, updates, band] = await Promise.all([
    model.boardModel(fan.profileId, fan.email, null),
    model.boardUpdates(fan.profileId, fan.email, null),
    model.suggestionsModel(fan.profileId, fan.email, null),
  ]);
  return {
    firstName: board.firstName,
    campaigns: board.campaigns,
    updates,
    episodes: board.episodes,
    suggestions: band.suggestions,
    cardActivity: { ...board.activity, ...band.activity },
    cardActivityAsOf: model.homeAsOf(),
    isDemo: board.campaigns.length === 0,
  };
}

/** Both at one frozen instant; no read may degrade (each logs the read it empties). */
async function both(fan: HomeFan, on?: Db): Promise<{ next: DashboardData; oracle: DashboardData }> {
  const at = Date.now();
  const realNow = Date.now;
  const realError = console.error;
  const errors: unknown[][] = [];
  Date.now = () => at;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    const next = on ? await fromBundles(on, fan, at) : await current(fan);
    const oracle = await oracleDashboard(on ?? db, identityOf(fan), new Date(at).toISOString());
    assert.deepEqual(errors, [], "a read degraded");
    return { next, oracle };
  } finally {
    Date.now = realNow;
    console.error = realError;
  }
}

/** Equal but for the updates, which must hold every row the oracle matched (and may hold more). */
function sameAsOracle(name: string, { next, oracle }: { next: DashboardData; oracle: DashboardData }) {
  const strip = ({ cardActivityAsOf: _asOf, updates: _updates, ...rest }: DashboardData) => rest;
  assert.equal(JSON.stringify(strip(next)), JSON.stringify(strip(oracle)), `${name}: the new path returns the oracle's bytes`);
  const ids = new Set(next.updates.map((u) => u.id));
  if (next.updates.length < 8) for (const u of oracle.updates) assert.ok(ids.has(u.id), `${name}: the oracle's update ${u.id} is still shown`);
  for (const u of next.updates) assert.ok(next.campaigns.some((c) => c.id === u.campaignId), `${name}: update ${u.id} is on one of the fan's campaigns`);
}

for (const name of ["maya", "rich", "empty"] as const) {
  test(`${name}: the dashboard equals the frozen loader's, both drivers and the page's entries (updates: a superset)`, async () => {
    for (const [driver, on] of drivers()) sameAsOracle(`${name} (${driver})`, await both(fans[name], on));
    const run = await both(fans[name]);
    sameAsOracle(`${name} (the page's entries)`, run);
    if (name === "empty") {
      assert.deepEqual(run.next.campaigns, []);
      assert.equal(run.next.isDemo, true);
    } else {
      assert.ok(run.next.campaigns.length > 0, `${name} has a board`);
      assert.ok(run.next.suggestions.length > 0, `${name} has suggestions`);
    }
  });
}

test("the updates panel matches a campaign whose nominee's slug is not their X handle (by the nomination's ids)", async () => {
  const { next, oracle } = await both(fans.maya);
  const slugIsNotHandle = (campaignId: string) => {
    const c = next.campaigns.find((x) => x.id === campaignId);
    return !!c && c.href.split("/")[4] !== (c.nomineeXHandle ?? "").replace(/^@/, "").toLowerCase();
  };
  assert.ok(next.updates.some((u) => slugIsNotHandle(u.campaignId)), "Maya sees updates on a campaign whose nominee's slug is not their handle");
  assert.equal(oracle.updates.filter((u) => slugIsNotHandle(u.campaignId)).length, 0, "before: none matched");
});

test("the runners turned into builders answer what they did, both drivers", async () => {
  for (const [, db] of drivers()) for (const fan of Object.values(fans)) {
    const viewer = { profileId: fan.profileId, email: fan.email };
    const account = JSON.stringify(await frozen.getViewerAccount(db, { profileId: fan.profileId }));
    assert.equal(JSON.stringify(await getViewerAccount(db, { profileId: fan.profileId })), account, "getViewerAccount");
    const [row] = await viewerAccountQuery(db, { profileId: fan.profileId });
    assert.equal(JSON.stringify(row ?? null), account, "viewerAccountQuery's row");
    assert.equal(JSON.stringify(await listPaidBoosts(db, { profileId: fan.profileId })), JSON.stringify(await frozen.listPaidBoosts(db, { profileId: fan.profileId })), "listPaidBoosts");
    const favorites = await listNominationFavorites(db, { profileId: fan.profileId, limit: 50 });
    const pairs = favoritePairs(favorites);
    const sorted = (v: { voted: string[]; counts?: Record<string, number> }) => JSON.stringify({ ...v, voted: [...v.voted].sort() });
    for (const withCounts of [false, true]) {
      assert.equal(sorted(await listViewerVotes(db, { viewer, pairs, withCounts })), sorted(await frozenViewerVotes(db, { viewer, pairs, withCounts })), "listViewerVotes");
    }
    const podcastIds = Array.from(new Set(favorites.map((f) => f.podcast_id))).slice(0, 6);
    // The rule in SQL: shows alone, people alone, and both (pairings, a nomination surfaced by a show and a person), at several limits.
    for (const xHandles of [[], ["@lexfridman", "elonmusk"], ["@sama", "@ID_AA_Carmack", "jordanbpeterson", "@karaswisher"]]) {
      for (const [shows, limit] of [[podcastIds, 8], [podcastIds, 3], [[], 8], [podcastIds, 30]] as const) {
        assert.equal(
          JSON.stringify(await listRecommendedNominations(db, { podcastIds: shows, xHandles, limit })),
          JSON.stringify(await frozen.listRecommendedNominations(db, { podcastIds: shows, xHandles, limit })),
          `listRecommendedNominations (${shows.length} shows, ${xHandles.length} people, limit ${limit})`,
        );
      }
    }
  }
});

test("the suggestions bundle ranks in SQL (the frozen runner's order) and reads tickers only for the cards it ranks", async () => {
  for (const [driver, on] of drivers()) for (const name of ["maya", "rich"] as const) {
    const fan = fans[name];
    const bundle = await getHomeSuggestions(on, { profileId: fan.profileId });
    const favorites = await listNominationFavorites(on, { profileId: fan.profileId, limit: 50 });
    const podcastIds = Array.from(new Set(favorites.map((f) => f.podcast_id))).slice(0, HOME_SUGGESTION_SHOWS);
    const oracle = await frozen.listRecommendedNominations(on, { podcastIds, xHandles: [], limit: HOME_SUGGESTIONS });
    assert.equal(JSON.stringify(bundle.personalized), JSON.stringify(oracle), `${name} (${driver}): the ranking`);
    assert.ok(bundle.personalized.length > 0 && bundle.personalized.length <= HOME_SUGGESTIONS, `${name} (${driver}): at most ${HOME_SUGGESTIONS} cards`);
    assert.deepEqual(
      Object.keys(bundle.tickers).sort(),
      bundle.personalized.map((n) => nominationActivityKey({ podcastId: n.podcast.id, nomineeProfileId: n.nominee.id })).sort(),
      `${name} (${driver}): tickers for the ranked cards only`,
    );
    // Each ranked card's pledge offer, in the same statement: the one-pair reads' answer.
    const offers: Record<string, unknown> = {};
    for (const n of bundle.personalized) {
      if (n.podcast.slug && n.nominee.slug) offers[`${n.podcast.id}:${n.nominee.id}`] = await oneOffer(on, { podcastSlug: n.podcast.slug, nomineeSlug: n.nominee.slug });
    }
    assert.deepEqual(bundle.offers, offers, `${name} (${driver}): the cards' pledge offers`);
  }
});

test("the trending deck reads each card's pledge offer in its own statement", async () => {
  for (const [driver, on] of drivers()) {
    const deck = await getTrendingWithActivity(on, { limit: loaders.TRENDING.limit, recentDays: loaders.TRENDING.days });
    assert.ok(deck.nominations.length > 0, `${driver}: a deck`);
    const offers: Record<string, unknown> = {};
    for (const n of deck.nominations) {
      if (n.podcast.slug && n.nominee.slug) offers[`${n.podcast.id}:${n.nominee.id}`] = await oneOffer(on, { podcastSlug: n.podcast.slug, nomineeSlug: n.nominee.slug });
    }
    assert.deepEqual(deck.offers, offers, `${driver}: the deck's pledge offers`);
  }
});
