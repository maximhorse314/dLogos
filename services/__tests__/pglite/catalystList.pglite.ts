// A nomination's catalyst list (`services/catalysts` `listCatalysts`: Key Catalysts, "Championed by",
// the share step's tags) against real SQL (PGlite, demo schema): the order, the first page and its
// total, rally counts, the one-link fallback, the catalyst page link and the linked profile; rallies
// (`recordRally`) and the on-demand research claim (`requestCatalystResearch`). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { nominationCatalystRallies, nominationCatalysts, nominationSignatures, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { getRallyCount, listCatalysts, readPairCatalysts, recordRally, requestCatalystResearch } from "@/services/catalysts";

const id = (n: number) => `00000000-0000-4000-9200-${String(n).padStart(12, "0")}`;

const SHOW = { id: id(1), slug: "catalyst-list-show", name: "Catalyst List Show" };
const NOMINEE = { id: id(11), slug: "nina-list-c2a011", firstName: "Nina", lastName: "List" };
const OTHER = { id: id(12), slug: "omar-list-c2a012", firstName: "Omar", lastName: "List" };
const MAYA = { id: id(21), slug: "maya-list-c2a021", xHandle: "@mayalist", firstName: "Maya", lastName: "List", bio: "Writes", xFollowerCount: 1200 };
const SAM = { id: id(22), slug: "sam-list-c2a022", firstName: "Sam", lastName: "List" };
const RESEARCHED = { id: id(23), slug: "rae-list-c2a023", xHandle: "@raelist", firstName: "Rae", lastName: "List" };

const row = (n: number, over: Partial<typeof nominationCatalysts.$inferInsert>) => ({
  id: id(100 + n),
  podcastId: SHOW.id,
  nomineeProfileId: NOMINEE.id,
  name: `Catalyst ${n}`,
  displayOrder: 0,
  createdAt: "2026-10-01T00:00:00Z",
  ...over,
});

let seeded: Promise<Db> | null = null;

function db(): Promise<Db> {
  seeded ??= (async () => {
    const handle = await getDemoDb();
    await handle.insert(podcasts).values([SHOW]);
    await handle.insert(profiles).values([
      { ...NOMINEE, profileType: "reserved" },
      { ...OTHER, profileType: "reserved" },
      { ...MAYA, profileType: "reserved" },
      { ...SAM, profileType: "reserved" },
      { ...RESEARCHED, profileType: "reserved" },
    ]);
    await handle.insert(nominationCatalysts).values([
      // Researched, linked, never invited: no page.
      row(1, { name: "Rae", catalystProfileId: RESEARCHED.id, displayOrder: 1, createdAt: "2026-10-03T00:00:00Z", socialUrl: "https://linkedin.com/in/rae" }),
      // Championed (claimed with X): first, and their page by handle.
      row(2, { name: "Maya", catalystProfileId: MAYA.id, supported: true, displayOrder: 5, invitedAt: "2026-10-02T00:00:00Z", claimedAt: "2026-10-04T12:00:00Z", claimSource: "x", imageUrl: "https://store/maya.jpg", socialLinks: [{ platform: "x", url: "https://x.com/MayaList" }] }),
      // Invited, not claimed, no X handle: their page by slug.
      row(3, { name: "Sam", catalystProfileId: SAM.id, displayOrder: 1, createdAt: "2026-10-02T00:00:00Z", invitedAt: "2026-10-05T00:00:00Z" }),
      // Unlinked, ops-marked: no profile, so no page.
      row(4, { name: "Ops-marked", supported: true, displayOrder: 0 }),
      // Another nominee's: never listed here.
      row(5, { name: "Elsewhere", nomineeProfileId: OTHER.id }),
    ]);
    await handle.insert(nominationCatalystRallies).values([
      { catalystId: id(102), dedupeKey: "rally-key-0001" },
      { catalystId: id(102), dedupeKey: "rally-key-0002" },
      { catalystId: id(101), dedupeKey: "rally-key-0003" },
    ]);
    return handle;
  })();
  return seeded;
}

const subject = { podcastId: SHOW.id, nomineeProfileId: NOMINEE.id };

test("the seeded rows are loaded", async () => {
  const handle = await db();
  assert.equal((await handle.select().from(nominationCatalysts)).filter((r) => r.podcastId === SHOW.id).length, 5);
  assert.equal((await handle.select().from(nominationCatalystRallies)).length, 3, "every rally row (their catalysts are loaded)");
});

test("supported first, then display order, then oldest; only this nomination's rows", async () => {
  const page = await listCatalysts(await db(), subject);
  assert.deepEqual(
    page.catalysts.map((c) => c.name),
    ["Ops-marked", "Maya", "Sam", "Rae"],
  );
  assert.equal(page.total, 4);
});

test("a first page reads N rows and counts them all; rallies are counted per row (one statement)", async () => {
  const page = await listCatalysts(await db(), { ...subject, limit: 2 });
  assert.equal(page.catalysts.length, 2);
  assert.equal(page.total, 4);
  assert.deepEqual(page.catalysts.map((c) => [c.name, c.rally_count]), [["Ops-marked", 0], ["Maya", 2]]);
  const all = await listCatalysts(await db(), subject);
  assert.equal(all.catalysts.find((c) => c.name === "Rae")?.rally_count, 1);
});

test("the row's fields as the page renders them: the claim, the page link, the one-link fallback", async () => {
  const { catalysts } = await listCatalysts(await db(), subject);
  const byName = new Map(catalysts.map((c) => [c.name, c]));
  const maya = byName.get("Maya")!;
  assert.equal(maya.supported, true);
  assert.equal(maya.claimed_at, "2026-10-04T12:00:00.000Z");
  assert.equal(maya.catalyst_path, "/c/mayalist");
  assert.equal(maya.image_url, "https://store/maya.jpg");
  assert.deepEqual(maya.social_links, [{ platform: "x", url: "https://x.com/MayaList" }]);
  assert.equal(byName.get("Sam")!.catalyst_path, "/c/sam-list-c2a022", "invited, no X handle: by slug");
  assert.equal(byName.get("Rae")!.catalyst_path, null, "researched only: no page");
  assert.deepEqual(byName.get("Rae")!.social_links, [{ platform: "linkedin", url: "https://linkedin.com/in/rae" }]);
  assert.equal(byName.get("Ops-marked")!.catalyst_path, null, "no linked profile: no page");
  assert.equal(byName.get("Ops-marked")!.claimed_at, null);
  assert.equal(maya.created_at, "2026-10-01T00:00:00.000Z");
  assert.equal(maya.profile?.id, MAYA.id, "every row carries its linked profile");
});

test("the rows carry the linked profile", async () => {
  const { catalysts } = await listCatalysts(await db(), subject);
  const maya = catalysts.find((c) => c.name === "Maya")!;
  assert.equal(maya.catalyst_profile_id, MAYA.id);
  assert.deepEqual(maya.profile, {
    id: MAYA.id,
    slug: MAYA.slug,
    first_name: "Maya",
    last_name: "List",
    x_handle: "@mayalist",
    image_url: null,
    bio: "Writes",
    x_follower_count: 1200,
  });
  const unlinked = catalysts.find((c) => c.name === "Ops-marked")!;
  assert.equal(unlinked.catalyst_profile_id, null);
  assert.equal(unlinked.profile, null);
});

test("a nomination with no catalysts reads empty", async () => {
  const page = await listCatalysts(await db(), { podcastId: SHOW.id, nomineeProfileId: id(99), limit: 12 });
  assert.deepEqual(page, { catalysts: [], total: 0 });
});

async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return isAppError(error) ? error.code : `raw: ${String(error)}`;
  }
  return "no error";
}

test("a rally counts once per browser, on a catalyst of this podcast only", async () => {
  const handle = await db();
  const sam = (await listCatalysts(handle, subject)).catalysts.find((c) => c.name === "Sam")!;
  const first = await recordRally(handle, { podcastId: SHOW.id, catalystId: sam.id, dedupeKey: "browser-one" });
  assert.deepEqual(first, { rallyCount: 1, isNew: true });
  const again = await recordRally(handle, { podcastId: SHOW.id, catalystId: sam.id, dedupeKey: "browser-one" });
  assert.deepEqual(again, { rallyCount: 1, isNew: false }, "the same browser again is a no-op");
  assert.deepEqual(await getRallyCount(handle, { podcastId: SHOW.id, catalystId: sam.id }), { rallyCount: 1 });
  assert.equal(await codeOf(() => recordRally(handle, { podcastId: id(98), catalystId: sam.id, dedupeKey: "browser-two" })), "catalyst_not_found");
});

test("research: refused without a vote, claimed once, then running; the share step reads the status", async () => {
  const handle = await db();
  const now = new Date("2026-10-16T12:00:00Z");
  // Nobody voted for this pairing in the fixture: there is no nomination to research.
  assert.equal(await codeOf(() => requestCatalystResearch(handle, { podcastId: SHOW.id, nominee: NOMINEE.slug, now })), "nomination_not_found");
  assert.equal(await codeOf(() => requestCatalystResearch(handle, { podcastId: SHOW.id, nominee: "nobody-at-all", now })), "nomination_not_found");
  await handle.insert(nominationSignatures).values({ podcastId: SHOW.id, nomineeProfileId: NOMINEE.id, firstName: "Fan", lastName: "One", email: "fan1@example.com", inviteCode: "LISTFAN1" });
  const claimed = await requestCatalystResearch(handle, { podcastId: SHOW.id, nominee: NOMINEE.slug, now });
  assert.deepEqual(claimed, { status: "claimed", nomineeProfileId: NOMINEE.id });
  assert.equal((await requestCatalystResearch(handle, { podcastId: SHOW.id, nominee: NOMINEE.slug, now })).status, "running");
  // A run lost for 15 minutes is taken again.
  const later = new Date(now.getTime() + 16 * 60_000);
  assert.equal((await requestCatalystResearch(handle, { podcastId: SHOW.id, nominee: NOMINEE.slug, now: later })).status, "claimed");
  const read = await readPairCatalysts(handle, { podcastId: SHOW.id, nominee: NOMINEE.slug });
  assert.equal(read.researchStatus, "running");
  assert.equal(read.catalysts.length, 4);
  assert.deepEqual(await readPairCatalysts(handle, { podcastId: SHOW.id, nominee: "nobody-at-all" }), { catalysts: [], researchStatus: null });
});
