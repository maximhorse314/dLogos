// The catalyst claim's Drizzle reads and writes against real SQL (PGlite, demo schema): the invite
// (and the adoption of an unlinked researched row by its X handle), the profile made from X, the
// claim (and the fold into the claimer's own row), the champion's vote targets, what the page and
// the share card state (every signature counted, public or private), and "Championed by".
// `npm run test:pglite`; each file runs in its own process, so the rows below reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import type { Tweet } from "react-tweet/api";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { nominationCatalysts, nominationSignatures, podcastHosts, podcastManagers, podcasts, profiles, topics } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { podcastRole } from "@/lib/guard/roles";
import {
  addCatalystByHandle,
  addCatalysts,
  removeAddedCatalyst,
  claimCatalyst,
  claimCatalystInvites,
  findNominationBySlugs,
  findOrCreateCatalystProfile,
  inviteCatalyst,
  getCatalystPageHead,
  listCatalystPageOthers,
  loadCatalystCard,
  loadChampionVote,
  listCatalystInvites,
  listCatalysts,
  removeCatalyst,
  setCatalystClaimed,
  type InviteDeps,
} from "@/services/catalysts";
import { championFaces } from "@/app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/championedBy";
import { isRefCode, newRefCode } from "@/lib/catalysts/refCode";
import { catalystCardRequest } from "@/lib/catalysts/paths";
import { locate, resolvePage } from "@/services/shareCards/resolve";
import { drawInputs } from "@/services/shareCards/draw/facts";

const id = (n: number) => `00000000-0000-4000-9100-${String(n).padStart(12, "0")}`;

const SHOW = { id: id(1), slug: "catalyst-test-show", name: "Catalyst Test Show" };
const NOMINEE = { id: id(11), slug: "nathan-test-c1a001", xHandle: "@nathantest", firstName: "Nathan", lastName: "Test" };
const OTHER_NOMINEE = { id: id(12), slug: "sam-test-c1a002", xHandle: null, firstName: "Sam", lastName: "Test" };
const EMPTY_NOMINEE = { id: id(13), slug: "nobody-test-c1a003", xHandle: null, firstName: "Nobody", lastName: "Test" };
const MAYA = { id: id(21), slug: "maya-test-c1a021", xHandle: "@mayatest", firstName: "Maya", lastName: "Test", imageUrl: "https://store/maya.jpg" };
const VOTER = { id: id(31), slug: "ana-test-c1a031", firstName: "Ana", lastName: "Voter", email: "ana@example.com", imageUrl: "https://store/ana.jpg" };
const HIDDEN = { id: id(32), slug: "zed-test-c1a032", firstName: "Zed", lastName: "Private", email: "zed@example.com", imageUrl: "https://store/zed.jpg" };
const POSTED_AT = "2026-09-03T17:20:00.000Z";

const TWEET = {
  id_str: "1830000000000000001",
  created_at: POSTED_AT,
  text: "Nathan Test on the show would be the most uncomfortable 3 hours in podcast history",
  display_text_range: [0, 83],
  entities: { urls: [], hashtags: [], user_mentions: [], symbols: [] },
  user: { id_str: "4242", name: "Maya Test", screen_name: "mayatest", profile_image_url_https: "https://pbs.twimg.com/p/a_normal.jpg" },
} as unknown as Tweet;

let seeded: Promise<Db> | null = null;

/** Votes on the nominee: two before the post, then a public fan, a private one, one through Maya's code, and her own. */
function db(): Promise<Db> {
  seeded ??= (async () => {
    const handle = await getDemoDb();
    await handle.insert(podcasts).values([SHOW]);
    await handle.insert(profiles).values([
      { ...NOMINEE, profileType: "reserved" },
      { ...OTHER_NOMINEE, profileType: "reserved" },
      { ...EMPTY_NOMINEE, profileType: "reserved" },
      { ...MAYA, profileType: "reserved" },
      VOTER,
      HIDDEN,
    ]);
    const vote = (n: number, over: Partial<typeof nominationSignatures.$inferInsert>) => ({
      podcastId: SHOW.id,
      nomineeProfileId: NOMINEE.id,
      firstName: "Voter",
      lastName: String(n),
      email: `catalyst-voter-${n}@example.com`,
      inviteCode: `CATV${String(n).padStart(4, "0")}`,
      createdAt: "2026-08-01T00:00:00Z",
      ...over,
    });
    await handle.insert(nominationSignatures).values([
      vote(1, {}),
      vote(2, {}),
      vote(3, { signerId: VOTER.id, firstName: "Ana", isPublic: true, createdAt: "2026-09-10T00:00:00Z" }),
      vote(4, { signerId: HIDDEN.id, firstName: "Zed", isPublic: false, createdAt: "2026-09-11T00:00:00Z" }),
      vote(5, { referrerCode: "mayacode", createdAt: "2026-09-12T00:00:00Z" }),
      vote(6, { signerId: MAYA.id, referrerCode: "mayacode", createdAt: "2026-09-13T00:00:00Z" }),
      vote(7, { nomineeProfileId: OTHER_NOMINEE.id }),
    ]);
    await handle.insert(topics).values([
      { podcastId: SHOW.id, speakerProfileId: NOMINEE.id, source: "user", title: "A fan question", type: "question", creatorId: VOTER.id },
      { podcastId: SHOW.id, speakerProfileId: NOMINEE.id, source: "ai", title: "A seeded one", type: "question", creatorId: VOTER.id },
    ]);
    return handle;
  })();
  return seeded;
}

const deps = (over: Partial<InviteDeps> = {}): InviteDeps => ({
  getTweet: async () => TWEET,
  storePhoto: async (url: string | null) => (url ? `https://store/${url.split("/").pop()}` : null),
  ...over,
});

const rowsOn = async (nomineeProfileId: string) =>
  (await db()).select().from(nominationCatalysts).where(and(eq(nominationCatalysts.podcastId, SHOW.id), eq(nominationCatalysts.nomineeProfileId, nomineeProfileId)));

const base = { podcastId: SHOW.id, nomineeProfileId: NOMINEE.id, origin: "https://dlogos.xyz" };

/** The registry code a call throws (`raw: …` for anything else, `no error` when it resolves). */
async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return isAppError(error) ? error.code : `raw: ${String(error)}`;
  }
  return "no error";
}

test("the seeded rows are loaded", async () => {
  const handle = await db();
  const votes = await handle.select().from(nominationSignatures).where(eq(nominationSignatures.podcastId, SHOW.id));
  assert.equal(votes.length, 7);
  const [maya] = await handle.select().from(profiles).where(eq(profiles.id, MAYA.id));
  assert.ok(maya, "Maya's profile is loaded");
});

test("an invite by post: a new row with the quote, a rally code and a reply counted since the post", async () => {
  const data = await inviteCatalyst(await db(), { ...base, postUrl: "https://x.com/mayatest/status/1830000000000000001", deps: deps() });
  const link = `https://dlogos.xyz/c/mayatest?claim&nom=${SHOW.slug}/${NOMINEE.slug}`;
  assert.equal(data.inviteUrl, link);
  assert.equal(data.created, true);
  assert.equal(data.newInvite, true);
  assert.ok(isRefCode(data.refCode));
  // Six votes on the pair, four of them on or after the post's own date.
  assert.equal(data.replyDraft, `@mayatest you asked for Nathan Test on Catalyst Test Show. 4 people have voted for it since. It has your name on it: ${link}`);
  const [row] = await rowsOn(NOMINEE.id);
  assert.equal(row.catalystProfileId, MAYA.id);
  assert.equal(row.xHandle, NOMINEE.xHandle);
  assert.equal(row.supportProofUrl, "https://x.com/mayatest/status/1830000000000000001");
  assert.equal(row.supportQuote, TWEET.text);
  assert.ok(row.invitedAt);
  // The attribution votes above carry "mayacode"; use it as her rally code from here on.
  await (await db()).update(nominationCatalysts).set({ refCode: "mayacode" }).where(eq(nominationCatalysts.id, row.id));
});

test("a repeat invite keeps the row and its code", async () => {
  const result = await inviteCatalyst(await db(), { ...base, handle: "@mayatest", deps: deps() });
  assert.equal(result.newInvite, false);
  assert.equal(result.created, false);
  assert.equal(result.refCode, "mayacode");
  assert.equal((await rowsOn(NOMINEE.id)).length, 1);
});

test("an invite adopts an unlinked researched row by the X handle in its links, instead of adding a second", async () => {
  const handle = await db();
  const [researched] = await handle
    .insert(nominationCatalysts)
    .values([
      { podcastId: SHOW.id, nomineeProfileId: OTHER_NOMINEE.id, name: "Someone Else", socialLinks: [{ platform: "x", url: "https://x.com/notmaya" }] },
      { podcastId: SHOW.id, nomineeProfileId: OTHER_NOMINEE.id, name: "Maya (research)", socialLinks: [{ platform: "x", url: "https://x.com/MayaTest" }] },
    ])
    .returning({ id: nominationCatalysts.id })
    .then((rows) => rows.slice(1));
  const result = await inviteCatalyst(handle, { ...base, nomineeProfileId: OTHER_NOMINEE.id, handle: "@mayatest", deps: deps() });
  assert.equal(result.catalystId, researched.id);
  assert.equal(result.created, false);
  assert.equal(result.newInvite, true);
  const rows = await rowsOn(OTHER_NOMINEE.id);
  assert.equal(rows.length, 2);
  const adopted = rows.find((r) => r.id === researched.id)!;
  assert.equal(adopted.catalystProfileId, MAYA.id);
  assert.ok(adopted.invitedAt && adopted.refCode);
  assert.equal(rows.find((r) => r.id !== researched.id)!.catalystProfileId, null);
});

test("an invite is refused on a pairing nobody voted for, a mismatched handle and an unreadable post", async () => {
  const handle = await db();
  assert.equal(await codeOf(() => inviteCatalyst(handle, { ...base, nomineeProfileId: EMPTY_NOMINEE.id, handle: "@mayatest", deps: deps() })), "nomination_empty");
  const mismatch = { ...base, handle: "@someoneelse", postUrl: "https://x.com/mayatest/status/1830000000000000001", deps: deps() };
  assert.equal(await codeOf(() => inviteCatalyst(handle, mismatch)), "handle_mismatch");
  const unread = { ...base, postUrl: "https://x.com/a/status/1", deps: deps({ getTweet: async () => undefined }) };
  assert.equal(await codeOf(() => inviteCatalyst(handle, unread)), "post_not_found");
  assert.equal(await codeOf(() => inviteCatalyst(handle, { ...base, deps: deps() })), "handle_required");
});

test("a profile made from X: reserved, from the lookup, no username; a typo or an X outage makes nothing", async (t) => {
  t.mock.method(console, "warn", () => {}); // the refused lookup is logged on purpose
  const handle = await db();
  const none = { ...deps(), getXProfile: async () => null };
  assert.equal(await codeOf(() => findOrCreateCatalystProfile(handle, { handle: "@noraqiunntest" }, none)), "x_account_not_found");
  const outage = {
    ...deps(),
    getXProfile: async () => {
      throw new Error("limit");
    },
  };
  assert.equal(await codeOf(() => findOrCreateCatalystProfile(handle, { handle: "@noraquinntest" }, outage)), "x_unavailable");
  assert.equal((await handle.select().from(profiles).where(eq(profiles.xHandle, "@noraquinntest"))).length, 0);

  const found = { ...deps(), getXProfile: async () => ({ name: "Nora Quinn", bio: "Writes about AI", avatarUrl: "https://pbs.twimg.com/p/n.jpg", followers: 12_000 }) };
  const made = await findOrCreateCatalystProfile(handle, { handle: "@noraquinntest" }, found);
  assert.equal(made.created, true);
  const [row] = await handle.select().from(profiles).where(eq(profiles.xHandle, "@noraquinntest"));
  assert.equal(row.profileType, "reserved");
  assert.equal(row.nodeType, "kol");
  assert.equal(row.xFollowerCount, 12_000);
  assert.equal(row.username, null, "a reserved person gets no username");
  assert.equal(row.firstName, "Nora");
  assert.equal(row.imageUrl, "https://store/n.jpg");

  // Found again by handle, never made twice.
  const again = await findOrCreateCatalystProfile(handle, { handle: "@noraquinntest" }, deps());
  assert.equal(again.created, false);
  assert.equal(again.person.profileId, made.person.profileId);
});

test("the page states the nomination's facts: every vote counted, the ones she brought, only public faces", async () => {
  // Her post-bearing invite is public before a claim.
  const page = await getCatalystPageHead(await db(), "MayaTest", { now: () => new Date("2026-09-15T00:00:00Z") });
  assert.ok(page);
  assert.equal(page.claimed, false);
  const lead = page.lead;
  assert.equal(lead.nominee.slug, NOMINEE.slug);
  assert.equal(lead.voteCount, 6, "every signature, the private one too");
  assert.equal(lead.votesSinceAsked, 4);
  assert.equal(lead.votesThisWeek, 4);
  assert.equal(lead.broughtCount, 1, "two votes carry her code, one is her own");
  assert.equal(lead.fanTopicCount, 1, "fan-written only");
  assert.equal(lead.post?.postedAt, POSTED_AT);
  assert.equal(lead.catalystNumber, 1);
  assert.ok(lead.recentVoters.some((v) => v.imageUrl === VOTER.imageUrl));
  assert.ok(!JSON.stringify(page).includes("zed"), "the private voter is never pictured or named");
});

test("a post-less invite shows only on the invite link; the link's nomination leads", async () => {
  const handle = await db();
  // The adopted row on the other nominee has no post.
  assert.equal((await getCatalystPageHead(handle, "mayatest"))!.others, 0);
  assert.deepEqual(await listCatalystPageOthers(handle, "mayatest"), []);
  const onLink = await getCatalystPageHead(handle, "mayatest", { invite: true });
  assert.equal(onLink!.others, 1);
  const [other] = await listCatalystPageOthers(handle, "mayatest", { invite: true });
  assert.deepEqual([onLink!.lead.nominee.slug, other.nominee.slug].sort(), [NOMINEE.slug, OTHER_NOMINEE.slug].sort());
  const focus = { podcastSlug: SHOW.slug, guestSlug: OTHER_NOMINEE.slug };
  const focused = await getCatalystPageHead(handle, "mayatest", { invite: true, focus });
  assert.equal(focused!.lead.nominee.slug, OTHER_NOMINEE.slug);
  assert.equal(focused!.lead.post, null);
  assert.equal((await listCatalystPageOthers(handle, "mayatest", { invite: true, focus }))[0].nominee.slug, NOMINEE.slug);
  assert.equal(await getCatalystPageHead(handle, "not a handle!"), null);
  assert.equal(await getCatalystPageHead(handle, "nobodyhere"), null);
});

test("the share card's facts are read by slugs, and only for an invited or championing catalyst", async () => {
  const handle = await db();
  const card = await loadCatalystCard(handle, { podcastSlug: SHOW.slug, guestSlug: NOMINEE.slug, catalystSlug: MAYA.slug });
  assert.equal(card?.person.handle, "@mayatest");
  assert.equal(card?.nomination.voteCount, 6);
  assert.equal(await loadCatalystCard(handle, { podcastSlug: SHOW.slug, guestSlug: EMPTY_NOMINEE.slug, catalystSlug: MAYA.slug }), null);
  const nomination = await findNominationBySlugs(handle, { podcastSlug: SHOW.slug, guestSlug: NOMINEE.slug });
  assert.equal(nomination?.nominee.name, "Nathan Test");
});

test("the share card: the registry's address, built on the server from her row (the draw's facts)", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://storage.test";
  const handle = await db();
  const request = catalystCardRequest(MAYA.slug, { podcastSlug: SHOW.slug, guestSlug: NOMINEE.slug })!;
  const page = await resolvePage(handle, request.ref);
  assert.ok(page, "the nomination resolves");
  assert.equal(locate(page, request, null)?.path, `share/nomination/${SHOW.slug}/${NOMINEE.slug}/ck-${MAYA.slug}.jpg`);
  const inputs = await drawInputs(handle, page, request, null);
  assert.equal(inputs?.item.kind, "nomination-catalyst-card");
  const data = inputs!.item.data as { catalyst: { handle: string } | null; stats: Array<{ value: string; label: string }>; pageLabel: string; quote: string | null };
  assert.equal(data.catalyst?.handle, "@mayatest");
  assert.deepEqual(data.stats[0], { value: "6", label: "votes" });
  assert.equal(data.pageLabel, "dlogos.xyz/c/mayatest");
  assert.ok(data.quote?.startsWith("Nathan Test on the show"));
  // Someone with no invite on the nomination gets no card.
  const stranger = await drawInputs(handle, page, { ...request, param: VOTER.slug }, null);
  assert.equal((stranger!.item.data as { catalyst: unknown }).catalyst, null);
});

test("the claim champions every open invite for the verified handle, once", async () => {
  const handle = await db();
  const identity = { handle: "@mayatest", xUserId: "4242" };
  const first = await claimCatalystInvites(handle, { identity, profileId: MAYA.id, profileHandle: "@mayatest" });
  assert.equal(first.nominations.length, 2);
  assert.ok(first.nominations.every((n) => n.newlyClaimed && isRefCode(n.refCode)));
  for (const row of [...(await rowsOn(NOMINEE.id)), ...(await rowsOn(OTHER_NOMINEE.id))].filter((r) => r.catalystProfileId === MAYA.id)) {
    assert.equal(row.supported, true);
    assert.equal(row.claimSource, "x");
    assert.ok(row.claimedAt);
  }
  const again = await claimCatalystInvites(handle, { identity, profileId: MAYA.id, profileHandle: "@mayatest" });
  assert.ok(again.nominations.every((n) => !n.newlyClaimed));
  assert.equal(await codeOf(() => claimCatalystInvites(handle, { identity: { handle: "@nobodytest", xUserId: null }, profileId: VOTER.id, profileHandle: null })), "not_invited");
});

test("championed by: the claimer leads the nomination page's catalysts read and is pictured there; the page counts as claimed", async () => {
  const handle = await db();
  // The nomination page's own read (Key Catalysts and "Championed by"), the claim's Drizzle write seen at once.
  const list = await listCatalysts(handle, { podcastId: SHOW.id, nomineeProfileId: NOMINEE.id, limit: 12 });
  const lead = list.catalysts[0];
  assert.equal(lead.supported, true);
  assert.ok(lead.claimed_at);
  assert.equal(lead.catalyst_path, "/c/mayatest");
  const { faces } = championFaces(list.catalysts);
  assert.deepEqual(faces.map((f) => [f.name, f.href]), [[lead.name, "/c/mayatest"]]);
  const page = await getCatalystPageHead(handle, "mayatest");
  assert.equal(page?.claimed, true);
  assert.equal(page?.lead.champion, true);
});

test("a claim folds the invite into the claimer's own row, and leaves a row on the holder when the claimer does not hold the handle", async () => {
  const handle = await db();
  const [holder, claimer] = await handle
    .insert(profiles)
    .values([
      { id: id(41), slug: "kai-test-c1a041", xHandle: "@kaitest", firstName: "Kai", lastName: "Test", profileType: "reserved" },
      { id: id(42), slug: "kai-account-c1a042", firstName: "Kai", lastName: "Account", email: "kai@example.com" },
    ])
    .returning({ id: profiles.id });
  const [invite] = await handle
    .insert(nominationCatalysts)
    .values([
      { podcastId: SHOW.id, nomineeProfileId: NOMINEE.id, name: "Kai", catalystProfileId: holder.id, invitedAt: "2026-10-01T00:00:00Z", refCode: "kaicode1", supportProofUrl: "https://x.com/kaitest/status/9", supportQuote: "Do it" },
      { podcastId: SHOW.id, nomineeProfileId: NOMINEE.id, name: "Kai (own)", catalystProfileId: claimer.id },
    ])
    .returning({ id: nominationCatalysts.id });
  // The claimer's profile does not hold @kaitest: the row stays on the holder (the page resolves through the handle).
  const kept = await claimCatalystInvites(handle, { identity: { handle: "@kaitest", xUserId: null }, profileId: claimer.id, profileHandle: null });
  assert.equal(kept.nominations[0].catalystId, invite.id);
  const [stayed] = await handle.select().from(nominationCatalysts).where(eq(nominationCatalysts.id, invite.id));
  assert.equal(stayed.catalystProfileId, holder.id);
  assert.equal(stayed.supported, true);


  // The race the fold is for: the claimer holds the handle (as the X sign-in left it) while the invite
  // is still on the old profile, and the claimer already has a row: the invite folds into it.
  const [lee, leeAccount] = await handle
    .insert(profiles)
    .values([
      { id: id(43), slug: "lee-test-c1a043", xHandle: "@leetest", firstName: "Lee", lastName: "Test", profileType: "reserved" },
      { id: id(44), slug: "lee-account-c1a044", firstName: "Lee", lastName: "Account", email: "lee@example.com" },
    ])
    .returning({ id: profiles.id });
  const [, leeOwn] = await handle
    .insert(nominationCatalysts)
    .values([
      { podcastId: SHOW.id, nomineeProfileId: EMPTY_NOMINEE.id, name: "Lee", catalystProfileId: lee.id, invitedAt: "2026-10-01T00:00:00Z", refCode: "leecode1", supportProofUrl: "https://x.com/leetest/status/9", supportQuote: "Do it" },
      { podcastId: SHOW.id, nomineeProfileId: EMPTY_NOMINEE.id, name: "Lee (own)", catalystProfileId: leeAccount.id },
    ])
    .returning({ id: nominationCatalysts.id });
  const folded = await claimCatalystInvites(handle, { identity: { handle: "@leetest", xUserId: null }, profileId: leeAccount.id, profileHandle: "@leetest" });
  assert.equal(folded.nominations[0].catalystId, leeOwn.id);
  const left = await rowsOn(EMPTY_NOMINEE.id);
  assert.equal(left.length, 1, "one row per person per nomination");
  assert.equal(left[0].id, leeOwn.id);
  assert.equal(left[0].supported, true);
  assert.equal(left[0].refCode, "leecode1");
  assert.equal(left[0].supportQuote, "Do it");
});

/** `db` whose inserts into `table` fail, in every transaction and savepoint opened through it. */
function failingInserts(db: Db, table: unknown): Db {
  return new Proxy(db, {
    get(target, key, receiver) {
      if (key === "insert") {
        return (into: Parameters<Db["insert"]>[0]) => {
          if (into === table) throw new Error("insert refused");
          return target.insert(into);
        };
      }
      if (key === "transaction") {
        return (run: (tx: Db) => Promise<unknown>) => target.transaction((tx) => run(failingInserts(tx as unknown as Db, table)));
      }
      const value = Reflect.get(target, key, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as Db;
}

test("claimCatalyst: the handle from the X identity, the profile from the Supabase user, and the vote in the same transaction", async () => {
  const handle = await db();
  const supabaseUserId = "00000000-0000-4000-9100-000000000099";
  const identity = { handle: "@noraquinntest", xUserId: "777" };
  const claim = (over: Partial<Parameters<typeof claimCatalyst>[1]> = {}, on: Db = handle) =>
    claimCatalyst(on, { identity, supabaseUserId, accountEmail: "nora@example.com", ipHash: null, ...over });
  assert.equal(await codeOf(() => claim({ identity: null })), "x_required");
  assert.equal(await codeOf(() => claim()), "profile_missing");

  const [nora] = await handle.select({ id: profiles.id }).from(profiles).where(eq(profiles.xHandle, "@noraquinntest"));
  await handle.update(profiles).set({ supabaseUserId, email: "nora@example.com", firstName: "Nora", slug: "nora-quinn-c1a050" }).where(eq(profiles.id, nora.id));
  const [invite] = await handle
    .insert(nominationCatalysts)
    .values({ podcastId: SHOW.id, nomineeProfileId: NOMINEE.id, name: "Nora", catalystProfileId: nora.id, invitedAt: "2026-10-02T00:00:00Z" })
    .returning({ id: nominationCatalysts.id });

  // A vote that cannot be written takes the claim down with it: nothing is left half done.
  assert.match(await codeOf(() => claim({}, failingInserts(handle, nominationSignatures))), /insert refused/);
  const [untouched] = await handle.select().from(nominationCatalysts).where(eq(nominationCatalysts.id, invite.id));
  assert.equal(untouched.claimedAt, null);

  const claimed = await claim();
  assert.equal(claimed.claimerId, nora.id);
  assert.deepEqual(claimed.votes.map((v) => [v.target.podcast.slug, v.target.nominee.slug, v.vote.isNew]), [[SHOW.slug, NOMINEE.slug, true]]);
  const [vote] = await handle.select().from(nominationSignatures).where(eq(nominationSignatures.id, claimed.votes[0].vote.id));
  assert.deepEqual({ signer: vote.signerId, email: vote.email, isPublic: vote.isPublic, source: vote.source, name: vote.displayName }, { signer: nora.id, email: "nora@example.com", isPublic: true, source: "app", name: "Nora" });
  // Claimed again: nothing new, so no vote.
  assert.deepEqual((await claim()).votes, []);
});

test("the champion's vote skips what it cannot address and casts nothing without an email", async () => {
  const handle = await db();
  const claimed = [{ catalystId: "c", podcastId: SHOW.id, nomineeProfileId: NOMINEE.id, refCode: "x", newlyClaimed: true }];
  const voter = { profileId: MAYA.id, firstName: "Maya", lastName: null, username: null };
  assert.equal(await loadChampionVote(handle, { nominations: claimed, voter: { ...voter, email: null } }), null);
  assert.equal(await loadChampionVote(handle, { nominations: [{ ...claimed[0], newlyClaimed: false }], voter: { ...voter, email: "m@example.com" } }), null);
  const unknown = [{ ...claimed[0], nomineeProfileId: id(999) }];
  assert.equal(await loadChampionVote(handle, { nominations: unknown, voter: { ...voter, email: "m@example.com" } }), null);
  const vote = await loadChampionVote(handle, { nominations: claimed, voter: { ...voter, email: " M@Example.com " } });
  assert.equal(vote?.voter.email, "m@example.com");
});

test("ops: the hub's list with what each brought, mark, unmark and remove", async () => {
  const handle = await db();
  const listed = await listCatalystInvites(handle, { podcastId: SHOW.id, nomineeProfileId: NOMINEE.id });
  const maya = listed.catalysts.find((c) => c.person.profileId === MAYA.id)!;
  assert.equal(maya.broughtCount, 1);
  assert.equal(maya.pagePath, "/c/mayatest");
  assert.equal(maya.invitePath, `/c/mayatest?claim&nom=${SHOW.slug}/${NOMINEE.slug}`);

  const unmark = await setCatalystClaimed(handle, { catalystId: maya.catalystId, claimed: false });
  assert.equal(unmark.claimed, false);
  const mark = await setCatalystClaimed(handle, { catalystId: maya.catalystId, claimed: true });
  assert.deepEqual(mark, { catalystId: maya.catalystId, claimed: true, already: false });
  assert.equal((await setCatalystClaimed(handle, { catalystId: maya.catalystId, claimed: true })).already, true);
  const [row] = await handle.select().from(nominationCatalysts).where(eq(nominationCatalysts.id, maya.catalystId));
  assert.equal(row.claimSource, "admin");
  assert.equal(row.refCode, "mayacode", "the rally code survives");
  assert.equal(await codeOf(() => setCatalystClaimed(handle, { catalystId: id(998), claimed: true })), "catalyst_not_found");

  await removeCatalyst(handle, { catalystId: maya.catalystId });
  assert.equal((await handle.select().from(nominationCatalysts).where(eq(nominationCatalysts.id, maya.catalystId))).length, 0);
});

test("adding catalysts (the core every writer uses): one row per person, adopted by X link, a taken name writes nothing", async () => {
  const handle = await db();
  const GUEST = { id: id(14), slug: "gil-guest-c1a004", xHandle: null, firstName: "Gil", lastName: "Guest", profileType: "reserved" as const };
  await handle.insert(profiles).values(GUEST);
  const pair = { podcastId: SHOW.id, nomineeProfileId: GUEST.id };
  await handle.insert(nominationCatalysts).values({ ...pair, name: "Maya (researched)", socialUrl: "https://x.com/MayaTest" });
  const [first, again, named, nameOnly, taken] = await addCatalysts(handle, {
    ...pair,
    drafts: [
      { name: "Maya Test", catalystProfileId: MAYA.id, xHandle: "mayatest" },
      { name: "Maya Test", catalystProfileId: MAYA.id, xHandle: "mayatest" },
      { name: "Ana Voter", catalystProfileId: VOTER.id, displayOrder: 4, comment: "Why Ana", createdBy: VOTER.id },
      { name: "An Outlet", catalystProfileId: null, descriptor: "Newsroom" },
      { name: "An Outlet", catalystProfileId: HIDDEN.id },
    ],
  });
  assert.equal(first.status, "linked", "the unlinked row carrying her X link is hers");
  assert.deepEqual(again, { ...first, status: "listed" });
  assert.equal(named.status, "created");
  assert.equal(nameOnly.status, "created");
  assert.deepEqual(taken, { status: "name_taken", id: null });

  const rows = await rowsOn(GUEST.id);
  assert.equal(rows.length, 3);
  assert.equal(rows.find((r) => r.id === first.id)?.catalystProfileId, MAYA.id);
  const ana = rows.find((r) => r.id === named.id)!;
  assert.equal(ana.displayOrder, 4);
  assert.equal(ana.comment, "Why Ana");
  assert.equal(ana.createdBy, VOTER.id);
  assert.equal(ana.xHandle, null, "the nominee has no X handle");
  assert.equal(rows.find((r) => r.id === nameOnly.id)?.catalystProfileId, null);
});

test("who a caller is to a show (podcastRole): a dLogos address, the show's manager, one of its hosts", async () => {
  const handle = await db();
  const HOST = { id: id(61), slug: "hal-host-c1a041", firstName: "Hal", lastName: "Host", email: "hal@example.com", supabaseUserId: id(51) };
  const FAN = { id: id(62), slug: "fay-fan-c1a042", firstName: "Fay", lastName: "Fan", email: "fay@example.com", supabaseUserId: id(52) };
  await handle.insert(profiles).values([HOST, FAN]);
  await handle.insert(podcastHosts).values({ podcastId: SHOW.id, profileId: HOST.id });
  await handle.insert(podcastManagers).values({ podcastId: SHOW.id, email: "mo@show.fm", addedByEmail: "ops@dlogos.xyz" });

  const role = (actor: Parameters<typeof podcastRole>[1]["actor"], podcastId: string | null = SHOW.id) => podcastRole(handle, { actor, podcastId });
  assert.equal(await role({ email: "ops@dlogos.xyz" }, null), "admin", "staff on any show");
  assert.equal(await role({ email: " MO@show.fm " }), "manager");
  assert.equal(await role({ email: "hal@example.com", profileId: HOST.id }), "host", "by profile (the page's viewer)");
  assert.equal(await role({ email: "hal@example.com", userId: HOST.supabaseUserId }), "host", "by Supabase user (an action's token)");
  assert.equal(await role({ email: "hal@example.com", profileId: HOST.id }, id(2)), null, "a host of another show");
  assert.equal(await role({ email: "fay@example.com", userId: FAN.supabaseUserId }), null);
  assert.equal(await role({ email: undefined }), null);
});

test("the manual add: the person from X, credited to the adder, never a duplicate", async () => {
  const handle = await db();
  const GUEST = { id: id(15), slug: "gwen-guest-c1a005", xHandle: null, firstName: "Gwen", lastName: "Guest", profileType: "reserved" as const };
  await handle.insert(profiles).values(GUEST);
  const add = (h: string, over: Partial<InviteDeps> = {}) =>
    addCatalystByHandle(handle, { podcastId: SHOW.id, nominee: GUEST.slug, handle: h, addedByUserId: id(51), deps: deps(over) });

  const made = await add("@MayaTest");
  assert.equal(made.added, true);
  assert.equal(made.person.profileId, MAYA.id);
  assert.equal(made.catalyst?.id, made.catalystId, "the row as the list reads it, for the pill");
  assert.equal(made.catalyst?.profile?.x_handle, "@mayatest");
  const [row] = (await rowsOn(GUEST.id)).filter((r) => r.id === made.catalystId);
  assert.equal(row.createdBy, id(61), "the adder's profile, found by their Supabase user");
  assert.equal(row.invitedAt, null, "an add is not an invite");
  assert.deepEqual(row.socialLinks, [{ platform: "x", url: "https://x.com/mayatest" }]);
  assert.equal((await add("mayatest")).added, false, "already on the list");
  assert.equal((await add("mayatest")).catalystId, made.catalystId);

  const before = (await rowsOn(GUEST.id)).length;
  assert.equal(await codeOf(() => add("@nosuchperson", { getXProfile: async () => null })), "x_account_not_found");
  assert.equal(await codeOf(() => add("@")), "handle_required");
  assert.equal(await codeOf(() => addCatalystByHandle(handle, { podcastId: SHOW.id, nominee: "nobody-at-all", handle: "@mayatest", addedByUserId: null, deps: deps() })), "nomination_not_found");
  assert.equal((await rowsOn(GUEST.id)).length, before);
});

test("taking back an add: only the adder's own plain row; invited, claimed or someone else's stay", async () => {
  const handle = await db();
  const GUEST = { id: id(16), slug: "gus-guest-c1a006", xHandle: null, firstName: "Gus", lastName: "Guest", profileType: "reserved" as const };
  await handle.insert(profiles).values(GUEST);
  const pair = { podcastId: SHOW.id, nomineeProfileId: GUEST.id };
  const mine = (await addCatalystByHandle(handle, { podcastId: SHOW.id, nominee: GUEST.slug, handle: "@mayatest", addedByUserId: id(51), deps: deps() })).catalystId;
  const [theirs, invited, claimed] = await handle
    .insert(nominationCatalysts)
    .values([
      { ...pair, name: "Theirs", createdBy: id(62) },
      { ...pair, name: "Invited", createdBy: id(61), invitedAt: "2026-10-01T00:00:00Z", refCode: newRefCode() },
      { ...pair, name: "Claimed", createdBy: id(61), supported: true, claimedAt: "2026-10-02T00:00:00Z", claimSource: "x", refCode: newRefCode() },
    ])
    .returning({ id: nominationCatalysts.id });

  const remove = (catalystId: string, removedByUserId: string | null = id(51)) => removeAddedCatalyst(handle, { catalystId, removedByUserId });
  assert.equal(await codeOf(() => remove(mine, id(52))), "forbidden", "another person's add");
  assert.equal(await codeOf(() => remove(mine, null)), "forbidden", "no caller");
  assert.equal(await codeOf(() => remove(theirs.id)), "forbidden");
  assert.equal(await codeOf(() => remove(invited.id)), "forbidden", "an invite is the hub's to remove");
  assert.equal(await codeOf(() => remove(claimed.id)), "forbidden", "a champion is the hub's to remove");
  assert.equal(await codeOf(() => remove(id(997))), "catalyst_not_found");
  assert.equal((await rowsOn(GUEST.id)).length, 4);

  assert.deepEqual(await remove(mine), { catalystId: mine });
  assert.deepEqual((await rowsOn(GUEST.id)).map((r) => r.name).sort(), ["Claimed", "Invited", "Theirs"]);
});
