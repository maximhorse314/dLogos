// THE FAN'S PLEDGES ON /home, READ ON THE SERVER (2026-10-22): the board bundle reads the fan's own pledges in
// its own statement when the identity cookie carries the Supabase user a deep sign-in verified
// (`ServerIdentity.supabase_user_id`) and that user is still the profile's linked one (`verifiedBackerRef`,
// the mapping `resolvePledgeBacker` makes from a token). The pledges equal what `loadMyPledges` answers with
// the fan's token (`listBackerPledges`), through both drivers; a claim the profile is no longer linked to
// reads nothing; no claim reads nothing on the server (the island reads them, as before). The runner,
// rewritten over the bundle's builder, answers what it did (a frozen copy). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { podcastPledges, podcasts, profiles } from "@/db/schema";
import type { PledgeContract } from "@/interfaces/pledge";
import { listBackerPledges } from "@/services/pledges";
import { pledgeContractOf } from "@/services/pledges/contract";
import { snakeRow } from "@/services/pledges/rows";
import { getHomeBoard } from "@/services/dashboard";
import { seedHomeFans, type HomeFan } from "./_homeFixture";
import { installServerRender } from "./_render";
import { serveOverTcp } from "./_wire";

process.env.DEMO_MODE = "1";

const SB = "d3000000-0000-4000-8000-0000000c0001";

let db: Db;
let live: Db;
let stop: () => Promise<void>;
let fans: { maya: HomeFan; rich: HomeFan; empty: HomeFan };

before(async () => {
  db = await getDemoDb();
  fans = await seedHomeFans(db);
  // The rich fan signed in deep: their profile is linked to the Supabase user their cookie names.
  await db.update(profiles).set({ supabaseUserId: SB }).where(eq(profiles.id, fans.rich.profileId));
  const served = await serveOverTcp((db as unknown as { $client: PGlite }).$client);
  live = connectLive(served.url);
  stop = () => served.close();
  installServerRender();
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

const drivers = (): Array<[string, Db]> => [
  ["pglite", db],
  ["node-postgres", live],
];

// FROZEN 2026-10-22: `listBackerPledgeContracts` before it became `backerPledgeContractsQuery` + `toBackerPledgeContract`.
const nominee = alias(profiles, "nominee");
async function frozenBackerPledges(on: Db, profileId: string): Promise<PledgeContract[]> {
  const rows = await on
    .select({ pledge: podcastPledges, podcastImageUrl: podcasts.imageUrl, nomineeFirstName: nominee.firstName, nomineeLastName: nominee.lastName, nomineeImageUrl: nominee.imageUrl })
    .from(podcastPledges)
    .leftJoin(podcasts, eq(podcasts.id, podcastPledges.podcastId))
    .leftJoin(nominee, eq(nominee.id, podcastPledges.nomineeProfileId))
    .where(eq(podcastPledges.backerId, profileId))
    .orderBy(desc(podcastPledges.createdAt));
  return rows.map((r) => {
    const contract = pledgeContractOf(snakeRow(podcastPledges, r.pledge));
    contract.podcast_image_url = r.podcastImageUrl ?? null;
    const name = [r.nomineeFirstName, r.nomineeLastName].filter(Boolean).join(" ").trim() || null;
    if (r.nomineeImageUrl) contract.guest_image_url = r.nomineeImageUrl;
    if (name) contract.guest_name = name;
    return contract;
  });
}

test("the backer's pledges runner, now over the bundle's builder, answers what it did (both drivers)", async () => {
  for (const [driver, on] of drivers()) for (const fan of Object.values(fans)) {
    assert.equal(JSON.stringify(await listBackerPledges(on, { profileId: fan.profileId })), JSON.stringify(await frozenBackerPledges(on, fan.profileId)), `${driver}: ${fan.email}`);
  }
  assert.ok((await listBackerPledges(db, { profileId: fans.rich.profileId })).length > 0, "the rich fan has a pledge");
});

test("a verified backer: the board bundle carries the pledges loadMyPledges answers, in the same statement", async () => {
  for (const [driver, on] of drivers()) {
    const board = await getHomeBoard(on, { profileId: fans.rich.profileId, email: fans.rich.email, backer: SB });
    assert.equal(JSON.stringify(board.pledges), JSON.stringify(await listBackerPledges(on, { profileId: fans.rich.profileId })), `${driver}: the token read's pledges`);
  }
});

test("no claim reads nothing on the server; a claim the profile is not linked to reads nothing", async () => {
  const unclaimed = await getHomeBoard(db, { profileId: fans.rich.profileId, email: fans.rich.email });
  assert.equal(unclaimed.pledges, null, "not read: the island reads them with the fan's token");
  const stale = await getHomeBoard(db, { profileId: fans.rich.profileId, email: fans.rich.email, backer: "d3000000-0000-4000-8000-0000000c0002" });
  assert.deepEqual(stale.pledges, [], "another Supabase user's claim reads none of this profile's pledges");
  const maya = await getHomeBoard(db, { profileId: fans.maya.profileId, email: fans.maya.email, backer: SB });
  assert.deepEqual(maya.pledges, [], "a claim names one profile only");
});

test("the page's board model hands the island only the fields it folds in", async () => {
  const model: typeof import("@/app/(app)/home/_lib/model") = require("@/app/(app)/home/_lib/model");
  const board = await model.boardModel(fans.rich.profileId, fans.rich.email, SB);
  const pledges = await listBackerPledges(db, { profileId: fans.rich.profileId });
  assert.deepEqual(
    board.pledges,
    pledges.map((p) => ({ podcast_id: p.podcast_id, nominee_profile_id: p.nominee_profile_id ?? null, status: p.status, conditional_status: p.conditional_status, created_at: p.created_at, total_amount_cents: p.total_amount_cents })),
  );
  assert.equal((await model.boardModel(fans.rich.profileId, fans.rich.email, null)).pledges, null);
});
