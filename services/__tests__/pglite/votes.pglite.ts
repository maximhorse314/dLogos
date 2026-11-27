// The vote service against real SQL (PGlite, demo schema): the core (dedupe per pair and address,
// linking the signer, invite codes, numbering, the race on the unique constraint), every variant
// (public, private, admin, import), the listing and comment writes, removal, the viewer reads and
// the signature list (filters, redaction, keyset pages, counts), and the CSV import.
// `npm run test:pglite`; each file runs in its own process, so these rows reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { isAppError } from "@/lib/errors";
import { nominationSignatures as ns, nominationVideos, podcasts, profiles } from "@/db/schema";
import {
  addVoteAsAdmin,
  castBackerVote,
  castPrivateVote,
  castPublicVote,
  getSignatureById,
  getViewerSignature,
  importVote,
  importVotes,
  listNewestSignatures,
  listPublicSupporters,
  listSignatures,
  listViewerNominees,
  recordSignature,
  removeSignature,
  setSignatureComment,
  updateSignatureListing,
  type Pair,
  type Signer,
} from "@/services/votes";

const id = (n: number) => `00000000-0000-4000-9200-${String(n).padStart(12, "0")}`;
const SHOW = { id: id(1), slug: "votes-test-show", name: "Votes Test Show" };
const GUESTS = [11, 12, 13, 14, 15, 16, 17, 18, 25, 26].map((n) => ({ id: id(n), slug: `guest-test-v${n}`, firstName: "Guest", lastName: String(n), profileType: "reserved" }));
const FAN = { id: id(21), slug: "fan-test-v21", firstName: "Fia", lastName: "Fan", email: "fia@example.com", imageUrl: "https://store/fia.jpg" };
const OTHER = { id: id(22), slug: "other-test-v22", firstName: "Oto", lastName: "Other", email: "oto@example.com" };
const X_VOTER = { id: id(23), slug: "xvoter-test-v23", xHandle: "@xvotertest", firstName: "Xena", lastName: "Voter" };
const X_GUEST = { id: id(24), slug: "xguest-test-v24", xHandle: "@xguesttest", firstName: "Xavi", lastName: "Guest", profileType: "reserved" };

let seeded: Promise<Db> | null = null;
function db(): Promise<Db> {
  seeded ??= (async () => {
    const handle = await getDemoDb();
    await handle.insert(podcasts).values([SHOW]);
    await handle.insert(profiles).values([...GUESTS, FAN, OTHER, X_VOTER, X_GUEST]);
    return handle;
  })();
  return seeded;
}

const pair = (guest: number): Pair => ({ podcastId: SHOW.id, nomineeProfileId: id(guest) });
const signer = (email: string, over: Partial<Signer> = {}): Signer => ({ profileId: null, email, firstName: "Some", lastName: "One", displayName: "Some O.", ...over });
const vote = (guest: number, email: string, over: Partial<Signer> = {}) => ({ pair: pair(guest), signer: signer(email, over), comment: null, ipHash: null, referrerCode: null });
const rowOf = async (signatureId: string) => (await (await db()).select().from(ns).where(eq(ns.id, signatureId)))[0];
const codeOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    return isAppError(error) ? error.code : `raw: ${String(error)}`;
  }
  return "no error";
};

test("the core: a new address gets a code, the next number and the app source; the same address gets its vote back, linked", async () => {
  const handle = await db();
  const first = await castPublicVote(handle, { ...vote(11, "New.Voter@Example.com"), comment: "  Because.  " });
  assert.equal(first.isNew, true);
  assert.match(first.inviteCode ?? "", /^[0-9A-F]{6}$/);
  assert.equal(first.signatureNumber, 1);
  assert.equal(first.comment, "Because.");
  const row = await rowOf(first.id);
  assert.equal(row.email, "new.voter@example.com");
  assert.equal(row.source, "app");
  assert.equal(row.isPublic, true);

  const again = await castPublicVote(handle, { ...vote(11, "new.voter@example.com", { profileId: FAN.id }), comment: "ignored" });
  assert.deepEqual({ id: again.id, isNew: again.isNew }, { id: first.id, isNew: false });
  assert.equal((await rowOf(first.id)).signerId, FAN.id, "the signer is linked to the address's signature");
  assert.equal((await rowOf(first.id)).comment, "Because.", "a repeat vote never overwrites the words");
});

test("numbering runs 1..n per pair and invite codes never repeat", async () => {
  const handle = await db();
  const votes = [];
  for (let n = 0; n < 12; n++) votes.push(await castPublicVote(handle, vote(12, `count-${n}@example.com`)));
  assert.deepEqual(votes.map((v) => v.signatureNumber), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.equal(new Set(votes.map((v) => v.inviteCode)).size, 12);
  assert.equal((await castPublicVote(handle, vote(13, "count-0@example.com"))).signatureNumber, 1, "another pair counts from 1");
});

test("the race: the loser of two first votes reads the winner's row back", async () => {
  const handle = await db();
  const input = vote(14, "racer@example.com");
  // A first vote's write runs in a transaction holding the pair's lock (`withAdvisoryLock`, a plain
  // transaction on PGlite). Its answer, faked: `answer` runs in its place.
  const answering = (answer: () => Promise<unknown[]>) =>
    new Proxy(handle, { get: (t, k, r) => (k === "transaction" ? () => answer() : Reflect.get(t, k, r)) }) as Db;
  // The other request's first vote committed after this statement's snapshot: no row back (the
  // insert met the winner's key, `existing` predates it). The loser reads the winner's row.
  const lost = await recordSignature(
    answering(async () => (await castPublicVote(handle, input), [])),
    { ...input, signer: { ...input.signer, profileId: FAN.id }, isPublic: true, source: "app" },
  );
  assert.equal(lost.isNew, false);
  const rows = await handle.select({ id: ns.id, signerId: ns.signerId }).from(ns).where(and(eq(ns.nomineeProfileId, id(14)), eq(ns.email, "racer@example.com")));
  assert.deepEqual(rows, [{ id: lost.id, signerId: FAN.id }], "one signature, linked to the loser's profile");
  // The same address raced on the unique key: its row comes back. A taken invite code with no such row is no vote: raw.
  const duplicate = async () => {
    throw Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505" });
  };
  assert.equal((await recordSignature(answering(duplicate), { ...input, isPublic: true, source: "app" })).id, lost.id);
  assert.match(await codeOf(() => recordSignature(answering(duplicate), { ...vote(14, "code-race@example.com"), isPublic: true, source: "app" })), /duplicate key/);
  // Any other failure is not a vote and propagates raw.
  const broken = answering(async () => {
    throw new Error("connection lost");
  });
  assert.equal(await codeOf(() => recordSignature(broken, { ...vote(14, "x@example.com"), isPublic: true, source: "app" })), "raw: Error: connection lost");
});

test("private vs public: a private vote is counted, listed as Anonymous and never a face", async () => {
  const handle = await db();
  const hidden = await castPrivateVote(handle, vote(15, "hidden@example.com", { profileId: OTHER.id, firstName: "Hid", displayName: "Hid D." }));
  await castPublicVote(handle, { ...vote(15, "fia@example.com", { profileId: FAN.id, firstName: "Fia", displayName: "Fia F." }), comment: "Do it" });
  assert.equal((await rowOf(hidden.id)).isPublic, false);
  assert.equal((await rowOf(hidden.id)).source, "app");

  const all = await listSignatures(handle, { pair: pair(15), withCount: true });
  assert.equal(all.total, 2);
  const shown = all.rows.find((r) => r.id === hidden.id)!;
  assert.deepEqual({ name: shown.displayName, first: shown.firstName, last: shown.lastName, signer: shown.signer }, { name: "Anonymous", first: null, last: null, signer: null });
  const fan = all.rows.find((r) => r.id !== hidden.id)!;
  assert.equal(fan.signer?.slug, FAN.slug);

  const faces = await listPublicSupporters(handle, { pair: pair(15), limit: 50 });
  assert.equal(faces.total, 1);
  assert.deepEqual(faces.supporters.map((s) => s.name), ["Fia F."]);
  assert.ok(faces.supporters[0].imageUrl, "a photo is render-ready");
});

test("an admin's vote is marked as the admin's; anyone else is refused", async () => {
  const handle = await db();
  const added = await addVoteAsAdmin(handle, { pair: pair(16), signer: signer("added@example.com"), isPublic: true, comment: null, actor: { isAdmin: true } });
  assert.equal((await rowOf(added.id)).source, "admin");
  assert.equal(await codeOf(() => addVoteAsAdmin(handle, { pair: pair(16), signer: signer("nope@example.com"), isPublic: true, comment: null, actor: { isAdmin: false } })), "forbidden");
});

test("an imported vote keeps its platform, post and date; the same person or post is never a second vote", async () => {
  const handle = await db();
  const post = "https://x.com/xvotertest/status/1830000000000000001";
  const imported = await importVote(handle, {
    pair: pair(17),
    signer: signer("xvotertest@imported.dlogos.xyz", { profileId: X_VOTER.id }),
    source: "x",
    contentUrl: post,
    createdAt: "2024-09-01T10:00:00.000Z",
    comment: null,
  });
  const row = await rowOf(imported.id);
  assert.equal(row.source, "x");
  assert.equal(row.contentUrl, post);
  assert.equal(new Date(String(row.createdAt)).toISOString(), "2024-09-01T10:00:00.000Z");

  const samePost = await importVote(handle, { pair: pair(17), signer: signer("other@example.com"), source: "x", contentUrl: post, createdAt: null, comment: null });
  assert.deepEqual({ id: samePost.id, isNew: samePost.isNew }, { id: imported.id, isNew: false });
  const samePerson = await importVote(handle, { pair: pair(17), signer: signer("different@example.com", { profileId: X_VOTER.id }), source: "reddit", contentUrl: null, createdAt: null, comment: null });
  assert.deepEqual({ id: samePerson.id, isNew: samePerson.isNew }, { id: imported.id, isNew: false });
});

test("the listing follows the backer on their own or an unclaimed vote, never on someone else's", async () => {
  const handle = await db();
  const unclaimed = await castPublicVote(handle, vote(11, "unclaimed@example.com"));
  await updateSignatureListing(handle, { signatureId: unclaimed.id, signerId: FAN.id, displayName: "Anonymous", isPublic: false });
  const row = await rowOf(unclaimed.id);
  assert.deepEqual({ signer: row.signerId, name: row.displayName, isPublic: row.isPublic }, { signer: FAN.id, name: "Anonymous", isPublic: false });
  assert.equal(await codeOf(() => updateSignatureListing(handle, { signatureId: unclaimed.id, signerId: OTHER.id, displayName: "x", isPublic: true })), "vote_not_yours");
  assert.equal(await codeOf(() => updateSignatureListing(handle, { signatureId: id(999), signerId: OTHER.id, displayName: "x", isPublic: true })), "not_found");
});

test("a pledge's vote: the backer's own (by profile, any address) takes the pledge's listing; else a new one with it", async () => {
  const handle = await db();
  const before = await castPublicVote(handle, vote(12, "old-address@example.com", { profileId: OTHER.id }));
  const typed = { firstName: "", lastName: "" };
  const backed = await castBackerVote(handle, { pair: pair(12), backerId: OTHER.id, typed, isPublic: false, ipHash: null });
  assert.deepEqual({ id: backed.id, isNew: backed.isNew }, { id: before.id, isNew: false });
  assert.deepEqual({ isPublic: (await rowOf(before.id)).isPublic, name: (await rowOf(before.id)).displayName }, { isPublic: false, name: "Anonymous" });

  const fresh = await castBackerVote(handle, { pair: pair(13), backerId: OTHER.id, typed: { firstName: "Otto", lastName: "" }, isPublic: true, ipHash: null });
  assert.equal(fresh.isNew, true);
  const row = await rowOf(fresh.id);
  assert.deepEqual(
    { isPublic: row.isPublic, signer: row.signerId, source: row.source, email: row.email, name: row.displayName },
    { isPublic: true, signer: OTHER.id, source: "app", email: OTHER.email, name: "Otto O." },
  );

  // Someone else's vote under the backer's address: refused, and the transaction leaves it as it was.
  const theirs = await castPublicVote(handle, vote(14, OTHER.email, { profileId: FAN.id }));
  assert.equal(await codeOf(() => castBackerVote(handle, { pair: pair(14), backerId: OTHER.id, typed, isPublic: false, ipHash: null })), "vote_not_yours");
  assert.equal((await rowOf(theirs.id)).isPublic, true);
  assert.equal(await codeOf(() => castBackerVote(handle, { pair: pair(14), backerId: id(19), typed, isPublic: false, ipHash: null })), "sign_in", "a backer with no address on file");
});

test("words land only on the signer's own signature on the pair", async () => {
  const handle = await db();
  const mine = await castPrivateVote(handle, vote(16, "commenter@example.com"));
  assert.equal(await codeOf(() => setSignatureComment(handle, { pair: pair(16), signatureId: mine.id, viewer: { profileId: null, email: "someone@else.com" }, comment: "hijack" })), "not_found");
  assert.equal(await codeOf(() => setSignatureComment(handle, { pair: pair(15), signatureId: mine.id, viewer: { profileId: null, email: "commenter@example.com" }, comment: "x" })), "not_found");
  assert.equal(await codeOf(() => setSignatureComment(handle, { pair: pair(16), signatureId: mine.id, viewer: { profileId: null, email: null }, comment: "x" })), "not_found");
  const saved = await setSignatureComment(handle, { pair: pair(16), signatureId: mine.id, viewer: { profileId: null, email: "COMMENTER@example.com" }, comment: " Mine. " });
  assert.equal(saved.isPublic, false);
  assert.equal((await rowOf(mine.id)).comment, "Mine.");
});

test("an admin removes a signature and its videos, only within its pair", async () => {
  const handle = await db();
  const doomed = await castPublicVote(handle, vote(16, "doomed@example.com"));
  await handle.insert(nominationVideos).values({ podcastId: SHOW.id, xHandle: "@guest16", nomineeProfileId: id(16), signatureId: doomed.id });
  assert.equal(await codeOf(() => removeSignature(handle, { pair: pair(16), signatureId: doomed.id, actor: { isAdmin: false } })), "forbidden");
  assert.equal(await codeOf(() => removeSignature(handle, { pair: pair(15), signatureId: doomed.id, actor: { isAdmin: true } })), "not_found");
  await removeSignature(handle, { pair: pair(16), signatureId: doomed.id, actor: { isAdmin: true } });
  assert.equal(await rowOf(doomed.id), undefined);
  assert.equal((await handle.select().from(nominationVideos).where(eq(nominationVideos.signatureId, doomed.id))).length, 0);
});

test("the viewer's own signature by profile or address; a signature by id only within its pair", async () => {
  const handle = await db();
  const own = await castPrivateVote(handle, vote(13, "viewer@example.com", { profileId: FAN.id }));
  assert.equal((await getViewerSignature(handle, { pair: pair(13), viewer: { profileId: FAN.id, email: null } }))?.id, own.id);
  assert.equal((await getViewerSignature(handle, { pair: pair(13), viewer: { profileId: null, email: "VIEWER@example.com" } }))?.id, own.id);
  assert.equal(await getViewerSignature(handle, { pair: pair(13), viewer: { profileId: null, email: null } }), null);
  assert.equal((await getSignatureById(handle, { pair: pair(13), signatureId: own.id }))?.id, own.id);
  assert.equal(await getSignatureById(handle, { pair: pair(11), signatureId: own.id }), null);
});

test("the list: keyset pages concatenate to the whole list, newest first; filters are data", async () => {
  const handle = await db();
  const whole = await listSignatures(handle, { pair: pair(12), limit: 100, withCount: true });
  assert.equal(whole.rows.length, whole.total);
  const paged = [];
  let cursor: string | null = null;
  do {
    const page = await listSignatures(handle, { pair: pair(12), limit: 5, cursor });
    paged.push(...page.rows.map((r) => r.id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(paged, whole.rows.map((r) => r.id));
  const dates = whole.rows.map((r) => new Date(String(r.createdAt)).getTime());
  assert.deepEqual(dates, [...dates].sort((a, b) => b - a));

  const withWords = await castPublicVote(handle, { ...vote(12, "words@example.com"), comment: "Words" });
  await handle.update(ns).set({ isFeatured: true }).where(eq(ns.id, withWords.id));
  await handle.insert(nominationVideos).values({ podcastId: SHOW.id, xHandle: "@guest12", nomineeProfileId: id(12), signatureId: withWords.id, moderationStatus: "approved", status: "ready" });
  for (const filter of [{ withComment: true }, { featuredOnly: true }, { withVideo: true }]) {
    const page = await listSignatures(handle, { pair: pair(12), filter, withCount: true });
    assert.deepEqual(page.rows.map((r) => r.id), [withWords.id], JSON.stringify(filter));
    assert.equal(page.total, 1);
  }
  assert.equal((await listSignatures(handle, { pair: pair(12), cursor: "not-a-cursor", limit: 1000 })).rows.length, whole.rows.length + 1, "a bad cursor reads from the top; the limit is clamped");
});

test("the newest signatures of many pairs in one read: per pair, newest first, redacted; public only on request", async () => {
  const handle = await db();
  const older = await castPublicVote(handle, vote(18, "older18@example.com"));
  const hidden = await castPrivateVote(handle, vote(18, "quiet18@example.com", { profileId: OTHER.id, firstName: "Quiet", lastName: "One" }));
  const open = await castPublicVote(handle, vote(18, "open18@example.com", { profileId: FAN.id, firstName: "Fia", lastName: "Fan" }));
  await handle.update(ns).set({ createdAt: "2019-01-01T00:00:00Z" }).where(eq(ns.id, older.id));
  await handle.update(ns).set({ createdAt: "2020-01-01T00:00:00Z" }).where(eq(ns.id, hidden.id));
  const newest = await listNewestSignatures(handle, { pairs: [pair(18), pair(12)], perPair: 2 });
  const eighteen = newest[`${SHOW.id}:${id(18)}`];
  assert.deepEqual(eighteen.map((r) => r.id), [open.id, hidden.id], "newest first, at most perPair");
  assert.deepEqual(
    { name: eighteen[1].displayName, first: eighteen[1].firstName, signer: eighteen[1].signer },
    { name: "Anonymous", first: null, signer: null },
    "a private signature is redacted",
  );
  assert.equal(eighteen[0].signer?.imageUrl, FAN.imageUrl, "a public one carries its signer");
  assert.equal(newest[`${SHOW.id}:${id(12)}`]?.length, 2);
  const publicOnly = await listNewestSignatures(handle, { pairs: [pair(18)], perPair: 5, filter: { publicOnly: true } });
  assert.deepEqual(publicOnly[`${SHOW.id}:${id(18)}`].map((r) => r.id), [open.id, older.id]);
  assert.deepEqual(await listNewestSignatures(handle, { pairs: [], perPair: 3 }), {});
});

test("the viewer's nominees on a show: by profile or address, private ones included", async () => {
  const handle = await db();
  const viewer = { id: id(27), slug: "viewer-test-v27", firstName: "Vic", lastName: "Viewer", email: "vic@example.com" };
  await handle.insert(profiles).values(viewer);
  await castPrivateVote(handle, vote(25, "nominees@example.com", { profileId: viewer.id }));
  await castPublicVote(handle, vote(26, "Nominees.Addr@example.com"));
  assert.deepEqual(await listViewerNominees(handle, { viewer: { profileId: viewer.id, email: null }, podcastId: SHOW.id }), [id(25)]);
  assert.deepEqual(
    (await listViewerNominees(handle, { viewer: { profileId: viewer.id, email: "nominees.addr@EXAMPLE.com" }, podcastId: SHOW.id })).sort(),
    [id(25), id(26)].sort(),
  );
  assert.deepEqual(await listViewerNominees(handle, { viewer: { profileId: null, email: null }, podcastId: SHOW.id }), []);
});

test("the import: people by handle or made from X, one vote per row dated as the post, the pages that got them", async () => {
  const handle = await db();
  const made: string[] = [];
  const people = {
    getXProfile: async (xHandle: string) => (xHandle === "@newfantest" ? { name: "New Fan", bio: null, avatarUrl: null, followers: 12 } : null),
    storePhoto: async () => null,
  };
  const csv = [
    "commenter_handle,nominee_handle,reply_url,timestamp",
    "@XVoterTest,@xguesttest,https://x.com/xvotertest/status/1830000000000000001,",
    "newfantest,xguesttest,https://www.reddit.com/r/podcasts/comments/abc,2025-11-16T22:51:00Z",
    "ghosttest,xguesttest,,",
    ",xguesttest,,",
    "@xvotertest,@xguesttest,https://x.com/xvotertest/status/1830000000000000001,",
  ].join("\n");
  const result = await importVotes(handle, { podcastUrl: `https://dlogos.xyz/podcasts/${SHOW.slug}`, csv, people: { ...people, getXProfile: async (u: string) => (made.push(u), people.getXProfile(u)) } });
  assert.deepEqual(result.summary, { total: 4, succeeded: 3, failed: 1, skippedRows: 1 });
  assert.deepEqual(result.rowErrors, [{ row: 5, error: "Missing commenter_handle" }]);
  assert.deepEqual(result.results.map((r) => [r.voterHandle, r.success, r.isNew ?? false]), [
    ["@xvotertest", true, true],
    ["@newfantest", true, true],
    ["@xvotertest", true, false],
    ["@ghosttest", false, false],
  ]);
  assert.equal(result.results[3].error, "Failed to process voter: @ghosttest");
  assert.deepEqual(made.sort(), ["@ghosttest", "@newfantest"], "only the missing people are looked up");
  assert.deepEqual(result.firstVotes, [{ podcastId: SHOW.id, nomineeProfileId: X_GUEST.id, xHandle: "@xguesttest" }]);
  assert.deepEqual(result.nominationUrls, [`/podcasts/${SHOW.slug}/guests/${X_GUEST.slug}`]);

  const rows = await handle.select().from(ns).where(eq(ns.nomineeProfileId, X_GUEST.id));
  const fromX = rows.find((r) => r.signerId === X_VOTER.id)!;
  assert.equal(fromX.source, "x");
  assert.equal(fromX.email, "xvotertest@imported.dlogos.xyz");
  assert.equal(fromX.displayName, "Xena V.");
  assert.equal(new Date(String(fromX.createdAt)).getUTCFullYear(), 2024, "dated from the post's own id");
  const fromReddit = rows.find((r) => r.signerId !== X_VOTER.id)!;
  // The signatures this import wrote, for the one `vote.recorded` side effect the route submits.
  assert.deepEqual([...result.newSignatureIds].sort(), [fromX.id, fromReddit.id].sort());
  assert.equal(fromReddit.source, "reddit");
  assert.equal(new Date(String(fromReddit.createdAt)).toISOString(), "2025-11-16T22:51:00.000Z");

  const refused = async (input: { podcastUrl: string; csv: string }) => {
    try {
      await importVotes(handle, { ...input, people });
    } catch (error) {
      return isAppError(error) ? [error.code, error.details?.reason] : String(error);
    }
    return "no error";
  };
  assert.deepEqual(await refused({ podcastUrl: "https://example.com/a/b", csv }), ["invalid_input", "podcast_url"]);
  assert.deepEqual(await refused({ podcastUrl: "no-such-show", csv }), ["not_found", "podcast"]);
  assert.deepEqual(await refused({ podcastUrl: SHOW.slug, csv: "commenter_handle\n@a" }), ["invalid_input", "columns"]);
  assert.deepEqual(await refused({ podcastUrl: SHOW.slug, csv: "commenter_handle,nominee_handle" }), ["invalid_input", "empty"]);
  assert.deepEqual(await refused({ podcastUrl: SHOW.slug, csv: "commenter_handle,nominee_handle\n,@a" }), ["invalid_input", "no_rows"]);
});
