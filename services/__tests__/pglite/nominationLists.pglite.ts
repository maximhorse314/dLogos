// P1's Drizzle reads and writes against real SQL (PGlite, demo schema): the pair resolver, the hidden
// pairs, the per-show and per-person lists, the speaker stats and Featured Fans, the page's details
// and updates, page views, and the viewer's vote reads (batch, by hints, the inviter, the X count).
// `npm run test:pglite`; each file runs in its own process, so these rows reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { isAppError } from "@/lib/errors";
import { episodeSpeakers, episodes, nominationBoosts, nominationSignatures as ns, nominationUpdates, podcastManagers, podcastNominationMetadata as meta, podcasts, profiles } from "@/db/schema";
import {
  deleteNominationUpdate,
  editNominationUpdate,
  getNominationMetadata,
  getSpeakerStats,
  listHiddenPairs,
  listNominationUpdates,
  listPodcastNominations,
  listSpeakerNominations,
  listSpeakerTopFans,
  listRecentlyVotedNominations,
  listSupporterPages,
  listSupporters,
  postNominationUpdate,
  recordPageView,
  resolvePair,
  updateNominationMetadata,
} from "@/services/nominations";
import { countVotesByHandle, findPublicInviter, findSignatureByHints, listViewerVotes, pairKey } from "@/services/votes";

const id = (n: number) => `00000000-0000-4000-9300-${String(n).padStart(12, "0")}`;
const SHOW_A = { id: id(1), slug: "lists-test-show-a", name: "Lists Show A" };
const SHOW_B = { id: id(2), slug: "lists-test-show-b", name: "Lists Show B" };
const ADA = { id: id(11), slug: "ada-test-l11", firstName: "Ada", lastName: "Guest", profileType: "reserved", xHandle: "@adalists", categories: ["tech"] };
const BEN = { id: id(12), slug: "ben-test-l12", firstName: "Ben", lastName: "Guest", profileType: "reserved" };
const FAN = { id: id(21), slug: "fan-test-l21", firstName: "Fia", lastName: "Fan", email: "fia@example.com", xHandle: "@fialists" };
const FAN2 = { id: id(22), slug: "fan-test-l22", firstName: "Gus", lastName: "Fan", email: "gus@example.com" };
const ADMIN = { email: "editor@dlogos.xyz", profileId: null };
const STRANGER = { email: "fan@example.com", profileId: null };

let n = 0;
const sig = (podcastId: string, nomineeProfileId: string, over: Partial<typeof ns.$inferInsert> = {}): typeof ns.$inferInsert => ({
  podcastId,
  nomineeProfileId,
  email: `voter${++n}@example.com`,
  inviteCode: `inv${n}`,
  firstName: "Voter",
  lastName: String(n),
  displayName: `Voter ${n}`,
  isPublic: true,
  createdAt: new Date(Date.UTC(2026, 0, 1 + n)).toISOString(),
  ...over,
});

let seeded: Promise<Db> | null = null;
function db(): Promise<Db> {
  seeded ??= (async () => {
    const handle = await getDemoDb();
    await handle.insert(podcasts).values([SHOW_A, SHOW_B]);
    await handle.insert(profiles).values([ADA, BEN, FAN, FAN2]);
    await handle.insert(ns).values([
      // Show A: Ada 3 (one private, two by Fia), Ben 1. Show B: Ada 2, hidden below.
      sig(SHOW_A.id, ADA.id, { signerId: FAN.id, email: FAN.email, inviteCode: "fia-code", comment: "Yes" }),
      sig(SHOW_A.id, ADA.id, { isPublic: false, inviteCode: "secretcode" }),
      sig(SHOW_A.id, ADA.id, { signerId: FAN2.id, email: FAN2.email }),
      sig(SHOW_A.id, BEN.id, { signerId: FAN.id, email: FAN.email }),
      sig(SHOW_B.id, ADA.id, { signerId: FAN.id, email: FAN.email }),
      sig(SHOW_B.id, ADA.id),
    ]);
    await handle.insert(meta).values([
      { podcastId: SHOW_A.id, nomineeProfileId: ADA.id, nominationStatus: "contacted", tags: ["ai"] },
      { podcastId: SHOW_B.id, nomineeProfileId: ADA.id, pageConfig: { hidden: true } },
    ]);
    return handle;
  })();
  return seeded;
}

const codeOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    return isAppError(error) ? error.code : `raw: ${String(error)}`;
  }
  return "ok";
};

test("resolvePair: by show id or slug and any person identifier; null when either is unknown", async () => {
  const handle = await db();
  const bySlug = await resolvePair(handle, { podcastSlug: SHOW_A.slug, nominee: ADA.slug });
  assert.deepEqual([bySlug?.podcastId, bySlug?.nomineeProfileId, bySlug?.podcastSlug], [SHOW_A.id, ADA.id, SHOW_A.slug]);
  assert.equal((await resolvePair(handle, { podcastId: SHOW_A.id, nominee: ADA.id }))?.nominee.slug, ADA.slug);
  assert.equal(await resolvePair(handle, { podcastId: SHOW_A.id, nominee: "nobody-000000" }), null);
  assert.equal(await resolvePair(handle, { podcastSlug: "no-such-show", nominee: ADA.slug }), null);
  assert.equal(await codeOf(() => resolvePair(handle, { nominee: ADA.slug })), "invalid_input");
});

test("listHiddenPairs: the hidden pair, with both slugs", async () => {
  const hidden = await listHiddenPairs(await db());
  assert.ok(hidden.some((h) => h.podcastId === SHOW_B.id && h.nomineeProfileId === ADA.id && h.podcastSlug === SHOW_B.slug && h.nomineeSlug === ADA.slug));
  assert.ok(!hidden.some((h) => h.podcastId === SHOW_A.id));
});

test("listPodcastNominations: ranked, counted (private included), status and tags, newest public signatures", async () => {
  const board = await listPodcastNominations(await db(), { podcastId: SHOW_A.id, include: { signatures: 5 } });
  assert.equal(board.total, 2);
  assert.deepEqual(
    board.rows.map((r) => [r.nominee.id, r.votes]),
    [
      [ADA.id, 3],
      [BEN.id, 1],
    ],
  );
  const ada = board.rows[0];
  assert.deepEqual(ada.status, { status: "contacted", url: null, note: null });
  assert.deepEqual(ada.tags, ["ai"]);
  assert.deepEqual(ada.nominee.categories, ["tech"]);
  assert.equal(ada.nominee.xHandle, "adalists");
  assert.equal(ada.signatures?.length, 2, "the private signature is not listed");
  assert.equal(ada.signatures?.[0].signer?.slug, FAN2.slug, "newest first");
  assert.equal(board.rows[1].status.status, "accepted");
  const one = await listPodcastNominations(await db(), { podcastId: SHOW_A.id, nomineeProfileId: BEN.id });
  assert.deepEqual([one.rows.length, one.rows[0].nominee.id, one.rows[0].signatures], [1, BEN.id, undefined]);
});

test("listPodcastNominations: a hidden nomination is in no row and no total", async () => {
  const board = await listPodcastNominations(await db(), { podcastId: SHOW_B.id });
  assert.deepEqual([board.rows, board.total], [[], 0]);
});

test("listSpeakerNominations: a person's shows, the hidden one left out; recent votes over a window", async () => {
  const list = await listSpeakerNominations(await db(), { nomineeProfileId: ADA.id, recentDays: 3650 });
  assert.equal(list.total, 1);
  assert.deepEqual(
    list.rows.map((r) => [r.podcast.id, r.votes, r.recentVotes]),
    [[SHOW_A.id, 3, 3]],
  );
});

test("getSpeakerStats / listSpeakerTopFans: hidden pairs out; fans counted on public signatures with a profile", async () => {
  const handle = await db();
  assert.deepEqual(await getSpeakerStats(handle, { nomineeProfileId: ADA.id }), { activeNominations: 1, totalSignatures: 3, fanCount: 3 });
  const { fans, total } = await listSpeakerTopFans(handle, { nomineeProfileId: ADA.id, limit: 10 });
  assert.equal(total, 2);
  assert.deepEqual(fans.map((f) => [f.slug, f.signatureCount]).sort(), [
    [FAN.slug, 1],
    [FAN2.slug, 1],
  ]);
});

test("metadata: defaults, then an admin's or the show manager's upsert; anyone else is refused", async () => {
  const handle = await db();
  const pair = { podcastId: SHOW_A.id, nomineeProfileId: BEN.id };
  const empty = await getNominationMetadata(handle, { pair });
  assert.deepEqual([empty.id, empty.nomination_status, empty.sources, empty.page_config], ["", "accepted", [], null]);
  assert.equal(await codeOf(() => updateNominationMetadata(handle, { pair, patch: { hook: "x" }, actor: STRANGER })), "forbidden");
  await handle.insert(podcastManagers).values({ podcastId: SHOW_A.id, email: "host@show.fm", addedByEmail: ADMIN.email });
  assert.equal((await updateNominationMetadata(handle, { pair, patch: { status_note: "Booked" }, actor: { email: "HOST@show.fm" } })).status_note, "Booked", "the show's manager may edit");
  assert.equal(await codeOf(() => updateNominationMetadata(handle, { pair: { podcastId: SHOW_B.id, nomineeProfileId: BEN.id }, patch: { hook: "x" }, actor: { email: "host@show.fm" } })), "forbidden", "not another show's");
  const saved = await updateNominationMetadata(handle, { pair, patch: { hook: "  A hook  ", custom_title: "", nomination_status: "scheduled" }, actor: ADMIN });
  assert.deepEqual([saved.hook, saved.custom_title, saved.nomination_status], ["A hook", null, "scheduled"]);
  const again = await updateNominationMetadata(handle, { pair, patch: { why_this_matters: "Because" }, actor: ADMIN });
  assert.deepEqual([again.id, again.hook, again.why_this_matters, again.status_note], [saved.id, "A hook", "Because", "Booked"], "only the patched field changes");
  assert.deepEqual((await getNominationMetadata(handle, { pair })).why_this_matters, "Because");
});

test("updates: post, list newest first with a total, edit, delete; another pair's update is not_found", async () => {
  const handle = await db();
  const pair = { podcastId: SHOW_A.id, nomineeProfileId: ADA.id };
  assert.equal(await codeOf(() => postNominationUpdate(handle, { pair, draft: { title: "T", content: "C" }, actor: STRANGER })), "forbidden");
  const first = await postNominationUpdate(handle, { pair, draft: { title: "First", content: "One" }, actor: ADMIN });
  await handle.update(nominationUpdates).set({ createdAt: "2026-01-01T00:00:00Z" }).where(eq(nominationUpdates.id, first.id));
  const second = await postNominationUpdate(handle, { pair, draft: { title: "Second", content: "Two" }, actor: ADMIN });
  const page = await listNominationUpdates(handle, { pair, limit: 1 });
  assert.deepEqual([page.total, page.updates.map((u) => u.id)], [2, [second.id]]);
  const edited = await editNominationUpdate(handle, { pair, updateId: first.id, edit: { content: "Edited" }, actor: ADMIN });
  assert.deepEqual([edited.title, edited.content], ["First", "Edited"]);
  const other = { podcastId: SHOW_A.id, nomineeProfileId: BEN.id };
  assert.equal(await codeOf(() => editNominationUpdate(handle, { pair: other, updateId: first.id, edit: { title: "X" }, actor: ADMIN })), "not_found");
  assert.equal(await codeOf(() => deleteNominationUpdate(handle, { pair: other, updateId: first.id, actor: ADMIN })), "not_found");
  assert.deepEqual(await deleteNominationUpdate(handle, { pair, updateId: first.id, actor: ADMIN }), { deleted: first.id });
  assert.equal((await listNominationUpdates(handle, { pair })).total, 1);
});

test("recordPageView: creates the row on the first view, then counts up (an X-less nominee too)", async () => {
  const handle = await db();
  const pair = { podcastId: SHOW_B.id, nomineeProfileId: BEN.id };
  assert.deepEqual(await recordPageView(handle, { pair }), { count: 1 });
  assert.deepEqual(await recordPageView(handle, { pair }), { count: 2 });
  const [row] = await handle.select({ views: meta.pageViewsCount }).from(meta).where(and(eq(meta.podcastId, pair.podcastId), eq(meta.nomineeProfileId, pair.nomineeProfileId)));
  assert.equal(row.views, 2);
});

test("listViewerVotes: by profile or address, private votes included; counts every signature", async () => {
  const handle = await db();
  const pairs = [
    { podcastId: SHOW_A.id, nomineeProfileId: ADA.id },
    { podcastId: SHOW_A.id, nomineeProfileId: BEN.id },
    { podcastId: SHOW_A.id, nomineeProfileId: ADA.id },
  ];
  const byProfile = await listViewerVotes(handle, { viewer: { profileId: FAN2.id, email: null }, pairs, withCounts: true });
  assert.deepEqual(byProfile.voted, [pairKey(pairs[0])]);
  assert.deepEqual(byProfile.counts, { [pairKey(pairs[0])]: 3, [pairKey(pairs[1])]: 1 });
  const byEmail = await listViewerVotes(handle, { viewer: { profileId: null, email: "FIA@example.com" }, pairs });
  assert.deepEqual(byEmail.voted.sort(), [pairKey(pairs[0]), pairKey(pairs[1])].sort());
  assert.equal(byEmail.counts, undefined);
  assert.deepEqual((await listViewerVotes(handle, { viewer: { profileId: null, email: null }, pairs })).voted, []);
});

test("findSignatureByHints / findPublicInviter: within the pair; a private signer's code reads as unknown", async () => {
  const handle = await db();
  const pair = { podcastId: SHOW_A.id, nomineeProfileId: ADA.id };
  assert.equal((await findSignatureByHints(handle, { pair, hints: { inviteCode: "fia-code" } }))?.inviteCode, "fia-code");
  assert.ok(await findSignatureByHints(handle, { pair, hints: { email: "gus@example.com" } }));
  assert.equal(await findSignatureByHints(handle, { pair: { ...pair, nomineeProfileId: BEN.id }, hints: { inviteCode: "fia-code" } }), null);
  assert.equal(await findSignatureByHints(handle, { pair, hints: {} }), null);
  assert.deepEqual(await findPublicInviter(handle, { pair, code: "fia-code" }), { name: "Voter 1", avatarUrl: null });
  assert.equal(await findPublicInviter(handle, { pair, code: "secretcode" }), null);
  assert.equal(await findPublicInviter(handle, { pair, code: "nope" }), null);
});

test("countVotesByHandle: the X account's profile and every vote it signed", async () => {
  const handle = await db();
  assert.deepEqual(await countVotesByHandle(handle, { xHandle: "FiaLists" }), { profileId: FAN.id, email: FAN.email, voteCount: 3 });
  assert.equal(await countVotesByHandle(handle, { xHandle: "@nobody-at-all" }), null);
});

/** FAN2's paid boost on SHOW_A × ADA, for the money flags. */
/** When the test boost was paid: a time of its own, apart from FAN2's vote (BLD-2578). */
const BOOSTED_AT = "2026-10-15T12:00:00.000Z";

async function withBoost<T>(handle: Db, work: () => Promise<T>): Promise<T> {
  const [boost] = await handle.insert(nominationBoosts).values({ podcastId: SHOW_A.id, nomineeProfileId: ADA.id, profileId: FAN2.id, amountCents: 500, status: "paid", paidAt: BOOSTED_AT }).returning({ id: nominationBoosts.id });
  try {
    return await work();
  } finally {
    await handle.delete(nominationBoosts).where(eq(nominationBoosts.id, boost.id));
  }
}

const ON = { boosted: true, pledged: true };

test("listSupporters: a tab's first page with its total, redacted, with each signer's money flags", async () => {
  const handle = await db();
  const subject = { podcastId: SHOW_A.id, nomineeProfileId: ADA.id };
  await withBoost(handle, async () => {
    const all = await listSupporters(handle, { ...subject, limit: 2, gates: ON });
    assert.equal(all.total, 3);
    assert.equal(all.rows.length, 2);
    const [newest, quiet] = all.rows;
    assert.deepEqual([newest.signer_id, newest.boosted, newest.boost_amount_cents], [FAN2.id, true, 500]);
    assert.notEqual(newest.created_at, BOOSTED_AT);
    assert.deepEqual([newest.boosted_at, newest.pledged_at], [BOOSTED_AT, null], "money carries its own time, not the vote's");
    assert.deepEqual([quiet.display_name, quiet.first_name, quiet.signer], ["Anonymous", null, null], "a private signature is redacted");
    const off = await listSupporters(handle, { ...subject, limit: 2, gates: { boosted: false, pledged: false } });
    assert.equal(off.rows[0].boosted, false, "a show with boosting off shows no flag");
  });
  const words = await listSupporters(handle, { ...subject, filter: { withComment: true }, limit: 10, gates: ON });
  assert.deepEqual([words.total, words.rows.map((r) => r.comment)], [1, ["Yes"]]);
  assert.equal((await listSupporters(handle, { ...subject, filter: { featuredOnly: true }, limit: 10, gates: ON })).total, 0);
});

test("listSupporterPages: several lists' first pages and their signers' money flags in one statement", async () => {
  const handle = await db();
  const subject = { podcastId: SHOW_A.id, nomineeProfileId: ADA.id };
  await withBoost(handle, async () => {
    const [all, words] = await listSupporterPages(handle, { ...subject, gates: ON, pages: [{ limit: 2 }, { filter: { withComment: true }, limit: 10 }] });
    assert.deepEqual([all.total, all.rows.length, words.total], [3, 2, 1]);
    assert.equal(all.rows[0].boost_amount_cents, 500);
    assert.deepEqual(all, await listSupporters(handle, { ...subject, limit: 2, gates: ON }), "listSupporters is its one-page case");
  });
});

test("listRecentlyVotedNominations: the most-voted pairs among the newest votes, each with its newest public voter", async () => {
  const handle = await db();
  // Dated after every fixture so the window holds only these.
  await handle.insert(ns).values([
    sig(SHOW_A.id, BEN.id, { signerId: FAN2.id, email: "late1@example.com", createdAt: "2099-01-01T00:00:00Z" }),
    sig(SHOW_B.id, ADA.id, { signerId: FAN.id, email: "late2@example.com", createdAt: "2099-01-02T00:00:00Z" }),
    sig(SHOW_A.id, BEN.id, { isPublic: false, email: "late3@example.com", createdAt: "2099-01-03T00:00:00Z" }),
  ]);
  const cards = await listRecentlyVotedNominations(handle, { window: 3, limit: 5 });
  assert.deepEqual(
    cards.map((c) => [c.podcast.slug, c.nominee?.slug, c.votes, c.lastVoter?.id ?? null]),
    [
      [SHOW_A.slug, BEN.slug, 2, null],
      [SHOW_B.slug, ADA.slug, 1, FAN.id],
    ],
    "most votes first; a private newest vote names nobody",
  );
  assert.equal(new Date(String(cards[0].lastVoteAt)).toISOString(), "2099-01-03T00:00:00.000Z");
  assert.equal((await listRecentlyVotedNominations(handle, { window: 3, limit: 1 })).length, 1);
});

test("a row carries its latest public appearance on that show (P5), null without one", async () => {
  const handle = await db();
  const SHOW_C = { id: id(3), slug: "lists-test-show-c", name: "Lists Show C" };
  await handle.insert(podcasts).values(SHOW_C);
  const [onA, laterOnA, onC] = await handle
    .insert(episodes)
    .values([
      { podcastId: SHOW_A.id, guid: "lists-ep-a1", slug: "lists-ep-a1", title: "Ada on A", datePublished: "2026-09-01T00:00:00.000Z" },
      { podcastId: SHOW_A.id, guid: "lists-ep-a2", slug: "lists-ep-a2", title: "Ada on A again", datePublished: "2026-10-03T00:00:00.000Z" },
      { podcastId: SHOW_C.id, guid: "lists-ep-c1", slug: "lists-ep-c1", title: "Ada on C", datePublished: "2026-10-20T00:00:00.000Z" },
    ])
    .returning({ id: episodes.id, podcastId: episodes.podcastId });
  const spoke = (e: { id: string; podcastId: string }, label: string) => ({
    episodeId: e.id,
    podcastId: e.podcastId,
    profileId: ADA.id,
    label,
    name: "Ada Guest",
    nameNorm: "ada guest",
    nameSource: "transcript",
    role: "guest",
    resolution: "resolved",
    confidence: 0.95,
    speakingMs: 900_000,
  });
  await handle.insert(episodeSpeakers).values([spoke(onA, "S1"), spoke(laterOnA, "S1"), spoke(onC, "S1")] as (typeof episodeSpeakers.$inferInsert)[]);

  const board = await listPodcastNominations(handle, { podcastId: SHOW_A.id });
  const byId = new Map(board.rows.map((r) => [r.nominee.id, r]));
  assert.deepEqual(byId.get(ADA.id)?.appearance, { podcastSlug: SHOW_A.slug, episodeSlug: "lists-ep-a2", title: "Ada on A again", publishedAt: "2026-10-03T00:00:00.000Z" });
  assert.equal(byId.get(BEN.id)?.appearance, null);

  const theirs = await listSpeakerNominations(handle, { nomineeProfileId: ADA.id });
  assert.equal(theirs.rows.find((r) => r.podcast.id === SHOW_A.id)?.appearance?.episodeSlug, "lists-ep-a2", "the appearance on show C is not this row's");
});
