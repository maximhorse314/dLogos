// The nomination page's reads that nominationBundles.pglite.ts does not cover — the gate, the live
// tier (counts, pledge totals, supporter tabs page by page, the pledge and boost boards, pledge
// activity, the activity marquee), the viewer tier (every signed-in case, the star, recovery, the
// inviter), the Server Actions' runners (voices / catalysts / updates / topics pages, tabs and sorts,
// the trending carousel) — return the bytes the base returned (`_oracle/`, frozen from 27a535fe0 on
// 2026-10-20), on every demo pair + `_liveSeed.ts`, through PGlite and through the live client over the
// wire. A refactor that changes a call updates the NEW side here, never the oracle. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import {
  getNominationCounts,
  getNominationGate,
  getNominationPageCore,
  getNominationViewer,
  listNominationUpdates,
  listRecentlyVotedNominations,
  listSupporterPages,
  listSupporters,
} from "@/services/nominations";
import { getNominationPagePledging, getPledgeTotalsByCause, getPublicPledgeStats, listPublicPledgeActivity } from "@/services/pledges";
import { getNominationPageBoosting } from "@/services/boosts";
import { listPodcastActivity } from "@/services/discovery";
import { listCatalysts } from "@/services/catalysts";
import { listEmbeddedMedia } from "@/services/media";
import { countTopicTabs, listTopicsWithStats } from "@/services/topics";
import { isNominationFavorite } from "@/services/favorites";
import { findPublicInviter, findSignatureByHints } from "@/services/votes";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { getNominationGate as oldGate } from "./_oracle/gate";
import { getNominationCounts as oldCounts } from "./_oracle/counts";
import { listRecentlyVotedNominations as oldRecent } from "./_oracle/recent";
import { getNominationPageViewer as oldViewer } from "./_oracle/viewerBase";
import {
  getNominationPagePledging as oldPledging,
  getPledgeTotalsByCause as oldTotalsByCause,
  getPublicPledgeStats as oldPledgeStats,
  listPublicPledgeActivity as oldPledgeActivity,
  nominationPageMoneyReads as oldMoney,
} from "./_oracle/pledgesPublic";
import { getNominationPageBoosting as oldBoosting } from "./_oracle/boosts";
import { listPodcastActivity as oldActivity } from "./_oracle/activity";
import { findPublicInviter as oldInviter, findSignatureByHints as oldHints } from "./_oracle/votesViewer";
import { countTopicTabs as oldTopicCounts, isNominationFavorite as oldFavorite } from "./_oracle/liveReads";
import { listSupporterPages as oldSupporterPages } from "./_oracle/sections";
import { listCatalysts as oldCatalysts } from "./_oracle/catalysts";
import { listNominationUpdates as oldUpdates } from "./_oracle/updates";
import { listEmbeddedMedia as oldEmbedded } from "./_oracle/embedded";
import { listTopicsWithStats as oldTopics } from "./_oracle/topics";
import { seedLiveDb, type SeedPair, type SeedPairs } from "./_liveSeed";
import { serveOverTcp } from "./_wire";

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let pairs: SeedPairs;

before(async () => {
  demo = await getDemoDb();
  pairs = await seedLiveDb(demo);
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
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
  if (JSON.stringify(actual) !== bytes) assert.deepStrictEqual(actual, expected, label);
  assert.equal(JSON.stringify(actual), bytes, `${label}: same values, different bytes (key order or types)`);
  seen.push(bytes);
}

/** Every one of these was compared on real rows (a substring of some expected JSON). */
function covered(name: string, needles: string[]) {
  for (const needle of needles) assert.ok(seen.some((json) => json.includes(needle)), `${name}: no comparison carried ${needle}`);
}

const ids = (p: SeedPair) => ({ podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId });
const slugs = (p: { podcastSlug: string; nomineeSlug: string }) => ({ podcastSlug: p.podcastSlug, nomineeSlug: p.nomineeSlug });

/** What the new reads take from the page's core (ids, money-flag switches). */
async function gatesOf(db: Db, p: SeedPair) {
  const core = await getNominationPageCore(db, { ...slugs(p), sectionDefaults: SECTION_VISIBILITY_DEFAULTS });
  assert.ok(core, `${p.label} has a core`);
  return core.money_flag_gates;
}

// ─── Entity tier ────────────────────────────────────────────────────────────

test("gate: every pair, the hidden pair, an unknown nominee", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of [...pairs.all, pairs.unknown]) same(`${driver} gate ${p.label}`, await getNominationGate(db, slugs(p)), await oldGate(db, slugs(p)));
  }
  covered("gate", ["\"hidden\":true", "\"hidden\":false"]);
});

// ─── Live tier ──────────────────────────────────────────────────────────────

test("counts and pledge totals: every pair", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs.all) {
      same(`${driver} counts ${p.label}`, await getNominationCounts(db, ids(p)), await oldCounts(db, ids(p)));
      same(`${driver} pledgeStats ${p.label}`, await getPublicPledgeStats(db, ids(p)), await oldPledgeStats(db, ids(p)));
      same(`${driver} totalsByCause ${p.label}`, await getPledgeTotalsByCause(db, ids(p)), await oldTotalsByCause(db, ids(p)));
    }
  }
  covered("counts", ["\"signatureCount\":26", "\"total_amount_cents\":", "\"organization_id\":"]);
});

test("supporters: every pair × tab (all / featured / comments) × page (past the end too); the live pair of lists", async () => {
  const tabs = { all: {}, featured: { featuredOnly: true }, comments: { withComment: true } } as const;
  for (const [driver, db] of drivers()) {
    for (const p of pairs.all) {
      const gates = await gatesOf(db, p);
      for (const [tab, filter] of Object.entries(tabs)) {
        for (const page of [1, 2, 3, 5, 9]) {
          const limit = page * NOMINATION_PAGE_LIMITS.signatures;
          const [old] = await oldSupporterPages(db, { ...ids(p), pages: [{ filter, limit }] }, oldMoney(db));
          same(`${driver} supporters ${p.label} ${tab} page ${page}`, await listSupporters(db, { ...ids(p), filter, limit, gates }), old);
        }
      }
      const pages = [
        { filter: tabs.all, limit: NOMINATION_PAGE_LIMITS.signatures },
        { filter: tabs.featured, limit: NOMINATION_PAGE_LIMITS.featuredSignatures },
        { filter: tabs.comments, limit: NOMINATION_PAGE_LIMITS.signatures },
      ];
      same(`${driver} supporter pages ${p.label}`, await listSupporterPages(db, { ...ids(p), pages, gates }), await oldSupporterPages(db, { ...ids(p), pages }, oldMoney(db)));
    }
  }
  covered("supporters", ["\"display_name\":\"Anonymous\"", "\"is_featured\":true", "\"boosted\":true", "\"pledged\":true", "\"rows\":[],\"total\":"]);
});

test("pledge board and pledge activity: every pair, the page's sizes and a small one", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of [...pairs.all, pairs.unknown]) {
      for (const limit of [NOMINATION_PAGE_LIMITS.pledgeBoard, 2]) {
        same(`${driver} pledging ${p.label} ${limit}`, await getNominationPagePledging(db, { ...slugs(p), limit }), await oldPledging(db, { ...slugs(p), limit }));
      }
    }
    for (const p of pairs.all) {
      for (const limit of [10, 2]) same(`${driver} pledge activity ${p.label} ${limit}`, await listPublicPledgeActivity(db, { ...ids(p), limit }), await oldPledgeActivity(db, { ...ids(p), limit }));
    }
  }
  covered("pledging", ["\"board\":[{\"rank\":1", "\"pledge_enabled\":true"]);
});

test("boost board: every pair at the page's size, load-more sizes, and every viewer's own (limit 0)", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of [...pairs.all, pairs.unknown]) {
      for (const limit of [NOMINATION_PAGE_LIMITS.boostList, 1, 3, 50]) {
        same(`${driver} boosting ${p.label} ${limit}`, await getNominationPageBoosting(db, { ...slugs(p), limit }), await oldBoosting(db, { ...slugs(p), limit }));
      }
    }
    for (const { pair, viewer } of pairs.viewers) {
      const q = { ...slugs(pair), limit: 0, viewerProfileId: viewer.profileId };
      same(`${driver} boosting ${pair.label} viewer ${viewer.label}`, await getNominationPageBoosting(db, q), await oldBoosting(db, q));
    }
  }
  covered("boosting", ["\"boost_enabled\":true", "\"boosts\":[{", "\"my_amount_cents\":1000"]);
});

test("activity marquee: every pair, desktop and mobile sizes, the next page by cursor", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs.all) {
      for (const limit of [NOMINATION_PAGE_LIMITS.activityFeed.desktop, NOMINATION_PAGE_LIMITS.activityFeed.mobile, 3]) {
        const old = await oldActivity(db, { ...ids(p), limit });
        same(`${driver} activity ${p.label} ${limit}`, await listPodcastActivity(db, { ...ids(p), limit }), old);
        if (old.nextCursor) {
          const q = { ...ids(p), limit, cursor: old.nextCursor };
          same(`${driver} activity ${p.label} ${limit} next`, await listPodcastActivity(db, q), await oldActivity(db, q));
        }
      }
    }
  }
  covered("activity", ["\"nextCursor\":\"", "\"kind\":\"vote\""]);
});

// ─── Viewer tier ────────────────────────────────────────────────────────────

test("viewer: the viewer bundle, the star, the own boost for every signed-in case", async () => {
  for (const [driver, db] of drivers()) {
    for (const { pair, viewer } of pairs.viewers) {
      const q = { ...slugs(pair), profileId: viewer.profileId, email: viewer.email };
      // The one-statement viewer bundle (by ids) carries the old four parts, plus the boost and the star (nominationViewer.pglite.ts).
      const next = await getNominationViewer(db, { pair: ids(pair), profileId: viewer.profileId, email: viewer.email });
      const { signature, profile, signer_stats, invite_code } = next ?? ({} as Record<string, unknown>);
      same(`${driver} viewer ${pair.label} ${viewer.label}`, next ? { signature, profile, signer_stats, invite_code } : null, await oldViewer(db, q));
      if (viewer.profileId) {
        const f = { profileId: viewer.profileId, ...ids(pair) };
        same(`${driver} favorite ${pair.label} ${viewer.label}`, await isNominationFavorite(db, f), await oldFavorite(db, f));
      }
    }
  }
  covered("viewer", ["\"signature\":{", "\"signer_stats\":{", "\"invite_code\":\"", "\"signature\":null", "true"]);
});

test("viewer recovery and the inviter: by id, invite code, address; public, private and unknown codes", async () => {
  const pair = ids(pairs.rich);
  const h = pairs.hints;
  const cases = [
    { signatureId: h.publicSignatureId },
    { signatureId: h.privateSignatureId },
    { inviteCode: h.publicInvite },
    { email: h.emailOnly },
    { email: h.emailOnly.toUpperCase() },
    { signatureId: "00000000-0000-4000-8000-000000000000", inviteCode: "zzzz", email: "nobody@example.com" },
  ];
  for (const [driver, db] of drivers()) {
    for (const hints of cases) same(`${driver} recovery ${JSON.stringify(hints)}`, await findSignatureByHints(db, { pair, hints }), await oldHints(db, { pair, hints }));
    for (const code of [h.publicInvite, h.privateInvite, "zzzz"]) same(`${driver} inviter ${code}`, await findPublicInviter(db, { pair, code }), await oldInviter(db, { pair, code }));
  }
  covered("recovery", ["\"inviteCode\":\"", "\"avatarUrl\":"]);
});

// ─── The Server Actions' runners ────────────────────────────────────────────

test("voices: media and links on every pair, Show more pages 1-4, both kinds, every status", async () => {
  for (const [driver, db] of drivers()) {
    for (const p of pairs.all) {
      const queries = [
        ...(["media", "link"] as const).flatMap((kind) => [1, 2, 3, 4].map((page) => ({ assetTypes: [kind], limit: page * NOMINATION_PAGE_LIMITS.embeddedMedia }))),
        { assetTypes: ["media", "link"] as ("media" | "link")[], limit: 6 },
      ];
      for (const q of queries) {
        const query = { surface: "nomination" as const, ...ids(p), ...q };
        same(`${driver} voices ${p.label} ${JSON.stringify(q)}`, await listEmbeddedMedia(db, query), await oldEmbedded(db, query));
      }
    }
  }
  covered("voices", ["\"assetType\":\"media\"", "\"assetType\":\"link\"", "\"total\":9", "\"total\":8"]);
});

test("catalysts and updates: every pair, the section's Show more pages", async () => {
  const visibleFor = (page: number) => 2 + (page - 1) * 5;
  for (const [driver, db] of drivers()) {
    for (const p of pairs.all) {
      for (const limit of [NOMINATION_PAGE_LIMITS.catalysts.desktop, 12, 24, 36]) {
        same(`${driver} catalysts ${p.label} ${limit}`, await listCatalysts(db, { ...ids(p), limit }), await oldCatalysts(db, { ...ids(p), limit }));
      }
      for (const limit of [visibleFor(1), visibleFor(2), visibleFor(3)]) {
        same(`${driver} updates ${p.label} ${limit}`, await listNominationUpdates(db, { pair: ids(p), limit }), await oldUpdates(db, { pair: ids(p), limit }));
      }
    }
  }
  covered("catalysts and updates", ["\"rally_count\":3", "\"total\":9"]);
});

test("topics (Shape): every pair × tab × sort × page, signed out and as a voter; the tab counts", async () => {
  const [{ rows: voters }] = [(await demo.execute(sql`select voter_id from topic_votes order by voter_id limit 1`)) as unknown as { rows: { voter_id: string }[] }];
  const voter = voters[0]?.voter_id ?? null;
  for (const [driver, db] of drivers()) {
    for (const p of pairs.all) {
      const scope = { podcastId: p.podcastId, speakerProfileId: p.nomineeProfileId, speakerXHandle: null };
      for (const type of ["statement", "question", null] as const) {
        for (const sort of ["most_upvoted", "most_recent"] as const) {
          for (const limit of [5, 10]) {
            for (const userId of [null, voter]) {
              const q = { ...scope, type, sort, trendingDays: 7, limit, offset: 0, userId };
              same(`${driver} topics ${p.label} ${JSON.stringify(q)}`, await listTopicsWithStats(db, q), await oldTopics(db, q));
            }
          }
        }
      }
      same(`${driver} topic counts ${p.label}`, await countTopicTabs(db, scope), await oldTopicCounts(db, scope));
    }
  }
  covered("topics", ["\"has_voted\":true", "\"type\":\"statement\"", "\"statements\":9"]);
});

test("trending nominees (site-wide): the page's window and a small one", async () => {
  for (const [driver, db] of drivers()) {
    for (const q of [{ window: 3000, limit: 20 }, { window: 10, limit: 3 }]) same(`${driver} trending ${JSON.stringify(q)}`, await listRecentlyVotedNominations(db, q), await oldRecent(db, q));
  }
  covered("trending", ["\"lastVoter\":{"]);
});
