// The one counting rule (decided 2026-10-15): every vote, fan and supporter count counts every
// signature, public and private; a private backer is counted, never named. Each Drizzle count of
// `nomination_signatures` is checked against a plain count of all the rows, and each list that
// names voters is checked for the private signer. `npm run test:pglite`; each file runs in its own
// process, so the rows inserted below reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sql, type SQL } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { nominationSignatures, podcasts, profiles } from "@/db/schema";
import { getPodcastCounts, getPodcastPageBundle, listPodcastCardsBySlug } from "@/services/podcasts";
import { countPodcastActivity, getSpeakerTotals, listNominationVoters, listRecentPublicVoters } from "@/services/discovery";
import { countNominations, countPodcasts, countSpeakers, listActivity, listNominationActivity, rankPodcastNominees } from "@/services/discovery";
import { getFanVoteCounts } from "@/services/profiles";
import { getNominationCounts } from "@/services/nominations";
import { listPublicSupporters, listSignatures } from "@/services/votes";

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const SHOW = { id: id(1), slug: "count-all-show" };
const OTHER_SHOW = { id: id(2), slug: "count-all-other-show" };
const MIXED_NOMINEE = id(11); // public, private, unset and anonymous votes
const PRIVATE_NOMINEE = id(12); // private votes only
const FAN = id(21); // votes in public
const SECRET_FAN = id(22); // votes in private only
const SECRET = { firstName: "Zebulon", lastName: "Quillfeather", slug: "zebulon-quillfeather", email: "zebulon@example.com", image: "https://example.com/zebulon.png" };

type Vote = { podcastId: string; nominee: string; signer: string | null; isPublic: boolean | null };
const VOTES: Vote[] = [
  { podcastId: SHOW.id, nominee: MIXED_NOMINEE, signer: FAN, isPublic: true },
  { podcastId: SHOW.id, nominee: MIXED_NOMINEE, signer: null, isPublic: true },
  { podcastId: SHOW.id, nominee: MIXED_NOMINEE, signer: SECRET_FAN, isPublic: false },
  { podcastId: SHOW.id, nominee: MIXED_NOMINEE, signer: null, isPublic: false },
  { podcastId: SHOW.id, nominee: MIXED_NOMINEE, signer: null, isPublic: null },
  { podcastId: SHOW.id, nominee: PRIVATE_NOMINEE, signer: SECRET_FAN, isPublic: false },
  { podcastId: SHOW.id, nominee: PRIVATE_NOMINEE, signer: null, isPublic: false },
  { podcastId: OTHER_SHOW.id, nominee: MIXED_NOMINEE, signer: FAN, isPublic: true },
  { podcastId: OTHER_SHOW.id, nominee: PRIVATE_NOMINEE, signer: SECRET_FAN, isPublic: false },
];

let seeded: Promise<Db> | null = null;

function db(): Promise<Db> {
  seeded ??= (async () => {
    const handle = await getDemoDb();
    await handle.insert(podcasts).values([
      // The Featured Fans board on, so the bundle's leaderboard is read too.
      { id: SHOW.id, slug: SHOW.slug, name: "Count All Show", pageConfig: { hero: { show_top_fans: true } } },
      { id: OTHER_SHOW.id, slug: OTHER_SHOW.slug, name: "Count All Other Show" },
    ]);
    await handle.insert(profiles).values([
      { id: MIXED_NOMINEE, slug: "count-all-mixed", xHandle: "@countallmixed", firstName: "Mixed", lastName: "Nominee", profileType: "reserved" },
      { id: PRIVATE_NOMINEE, slug: "count-all-private", xHandle: "@countallprivate", firstName: "Private", lastName: "Nominee", profileType: "reserved" },
      { id: FAN, slug: "count-all-fan", firstName: "Open", lastName: "Fan", email: "count-all-fan@example.com", imageUrl: "https://example.com/open-fan.png" },
      { id: SECRET_FAN, slug: SECRET.slug, firstName: SECRET.firstName, lastName: SECRET.lastName, email: SECRET.email, imageUrl: SECRET.image },
    ]);
    const handles = new Map([
      [MIXED_NOMINEE, "@countallmixed"],
      [PRIVATE_NOMINEE, "@countallprivate"],
    ]);
    await handle.insert(nominationSignatures).values(
      VOTES.map((v, i) => {
        const secret = v.isPublic !== true;
        return {
          podcastId: v.podcastId,
          nomineeProfileId: v.nominee,
          xHandle: handles.get(v.nominee) ?? null,
          signerId: v.signer,
          isPublic: v.isPublic,
          // Every non-public row carries the secret name, so a leak from any column shows.
          firstName: secret ? SECRET.firstName : "Voter",
          lastName: secret ? SECRET.lastName : String(i),
          displayName: secret ? `${SECRET.firstName} ${SECRET.lastName}` : null,
          email: secret ? `zebulon-${i}@example.com` : `count-all-${i}@example.com`,
          inviteCode: `COUNTALL${i}`,
        };
      }),
    );
    return handle;
  })();
  return seeded;
}

const rowsOf = (result: unknown): Record<string, unknown>[] => (result as { rows: Record<string, unknown>[] }).rows;
const one = async (query: SQL) => Number(Object.values(rowsOf(await (await db()).execute(query))[0] ?? {})[0] ?? 0);

/** Every signature matching `where`, public or not: what every count must equal. */
const all = (where: SQL) => one(sql`select count(*) from nomination_signatures where ${where}`);
const showVotes = (podcastId: string) => all(sql`podcast_id = ${podcastId}`);
const showNominees = (podcastId: string) => one(sql`select count(distinct nominee_profile_id) from nomination_signatures where podcast_id = ${podcastId}`);
const pairVotes = (podcastId: string, nominee: string) => all(sql`podcast_id = ${podcastId} and nominee_profile_id = ${nominee}`);

/** No trace of the private signer: name, slug, avatar or email. */
function assertUnnamed(value: unknown, where: string) {
  const text = JSON.stringify(value, (_k, v) => (v instanceof Map ? Object.fromEntries(v) : v)).toLowerCase();
  for (const trace of [SECRET.firstName, SECRET.lastName, SECRET.slug, SECRET.image, "zebulon"]) {
    assert.ok(!text.includes(trace.toLowerCase()), `${where} names the private signer (${trace})`);
  }
}

test("the seeded rows are loaded, with private and unset ones to count", async () => {
  assert.equal(await all(sql`email like 'count-all-%' or email like 'zebulon-%'`), VOTES.length);
  assert.ok(VOTES.some((v) => v.isPublic === false) && VOTES.some((v) => v.isPublic === null));
});

test("getPodcastCounts (podcast hero): every signature and every nominee", async () => {
  const result = await getPodcastCounts(await db(), { podcastId: SHOW.id });
  assert.equal(result.votes, await showVotes(SHOW.id));
  assert.equal(result.votes, 7);
  assert.equal(result.nominees, await showNominees(SHOW.id));
  assert.equal(result.nominees, 2, "a nominee with only private votes counts");
});

test("listPodcastCardsBySlug (similar pods) and countPodcasts (browse card) match the hero", async () => {
  const bySlug = await listPodcastCardsBySlug(await db(), { slugs: [SHOW.slug, OTHER_SHOW.slug] });
  const browse = await countPodcasts(await db(), [SHOW.id, OTHER_SHOW.id]);
  for (const show of [SHOW, OTHER_SHOW]) {
    const votes = await showVotes(show.id);
    assert.deepEqual(bySlug[show.slug], { imageUrl: null, host: null, nominees: await showNominees(show.id), votes });
    assert.equal(browse.get(show.id)?.votes, votes, "the browse card's number is the page's number");
    assert.equal(browse.get(show.id)?.nominations, await showNominees(show.id));
  }
});

test("countPodcastActivity (/for-hosts search): every vote and nominee", async () => {
  const counts = (await countPodcastActivity(await db(), [SHOW.id])).get(SHOW.id);
  assert.equal(counts?.votes, await showVotes(SHOW.id));
  assert.equal(counts?.nominations, await showNominees(SHOW.id));
});

test("getSpeakerTotals (/for-guests search) and countSpeakers (browse): every vote, show and fan", async () => {
  const totals = (await getSpeakerTotals(await db(), [MIXED_NOMINEE, PRIVATE_NOMINEE]));
  const browse = (await countSpeakers(await db(), [MIXED_NOMINEE, PRIVATE_NOMINEE]));
  for (const nominee of [MIXED_NOMINEE, PRIVATE_NOMINEE]) {
    const rows = VOTES.filter((v) => v.nominee === nominee);
    const shows = new Set(rows.map((v) => v.podcastId)).size;
    const votes = await all(sql`nominee_profile_id = ${nominee}`);
    assert.equal(votes, rows.length);
    assert.deepEqual(totals?.get(nominee), {
      votes,
      shows,
      fans: await one(sql`select count(distinct coalesce(signer_id::text, email)) from nomination_signatures where nominee_profile_id = ${nominee}`),
    });
    assert.equal(browse?.get(nominee)?.votes, votes);
    assert.equal(browse?.get(nominee)?.podcasts, shows);
  }
});

test("a nomination's counts (page, leaderboard, browse) are every signature", async () => {
  const keys = [MIXED_NOMINEE, PRIVATE_NOMINEE].map((nomineeProfileId) => ({ podcastId: SHOW.id, nomineeProfileId }));
  const browse = (await countNominations(await db(), keys));
  const ranked = (await rankPodcastNominees(await db(), { podcastId: SHOW.id, limit: 10 }));
  for (const nominee of [MIXED_NOMINEE, PRIVATE_NOMINEE]) {
    const votes = await pairVotes(SHOW.id, nominee);
    assert.equal((await getNominationCounts(await db(), { podcastId: SHOW.id, nomineeProfileId: nominee })).signatureCount, votes);
    assert.equal(browse?.get(`${SHOW.id}:${nominee}`)?.votes, votes);
    assert.equal(ranked?.rows.find((r) => r.nominee_profile_id === nominee)?.total_count, votes);
  }
  assert.equal(ranked?.total, 2);
});

test("the fan rail counts a fan's public votes only: on their own profile a private vote would name its backer", async () => {
  assert.deepEqual(await getFanVoteCounts(await db(), { profileId: SECRET_FAN }), { votes: 0, nominees: 0 });
  assert.deepEqual(await getFanVoteCounts(await db(), { profileId: FAN }), { votes: 2, nominees: 1 });
});

test("no list names the private signer", async () => {
  const handle = await db();
  const pairs = [MIXED_NOMINEE, PRIVATE_NOMINEE].map((nomineeProfileId) => ({ podcastId: SHOW.id, nomineeProfileId }));
  const supporters = await listPublicSupporters(handle, { pair: pairs[0], limit: 24 });
  assert.deepEqual(supporters.supporters.map((s) => s.name).sort(), ["Voter 0", "Voter 1"]);
  assertUnnamed(supporters, "listPublicSupporters");
  assertUnnamed(await listPublicSupporters(handle, { pair: pairs[1], limit: 24 }), "listPublicSupporters (private only)");
  for (const pair of pairs) {
    const listed = await listSignatures(handle, { pair, withCount: true });
    assertUnnamed(listed, "listSignatures");
    assert.equal(listed.total, listed.rows.length, "listSignatures counts every signature, private ones included");
  }
  assertUnnamed((await listNominationVoters(handle, { keys: pairs, perKey: 10 })), "listNominationVoters");
  assertUnnamed((await listRecentPublicVoters(handle, { scan: 1000 })), "listRecentPublicVoters");
  assertUnnamed((await listNominationActivity(handle, { requests: pairs })), "listNominationActivity");
  assertUnnamed((await listActivity(handle, { filter: { podcastId: SHOW.id }, types: ["vote"], limit: 100 })), "listActivity");
  const bundle = await getPodcastPageBundle(handle, { slug: SHOW.slug, limits: { nominations: 10 } });
  assert.ok(bundle?.nominations?.length, "the bundle lists the show's nominations");
  assertUnnamed(bundle?.nominations, "getPodcastPageBundle nominations");
  // The Featured Fans board: the public fan places on public votes; the private one never shows.
  assert.deepEqual(bundle?.top_fans?.map((f) => [f.signer_id, f.points]), [[FAN, 1]]);
  assertUnnamed(bundle?.top_fans, "getPodcastPageBundle top fans");
});
