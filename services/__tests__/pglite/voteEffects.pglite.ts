// The `vote.recorded` side effect's database half on PGlite: `votes.getVoteNotices` (each signature's
// show, nominee, signer, referrer, place on the pair and the pair's total, in one statement) and
// `notifications.notifyNewVotes` (the signer's NOMINATION_SIGNED row, the milestone fan-out once per
// crossed threshold, batches included, re-runs adding nothing). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { appConfigs, nominationSignatures as ns, notifications, podcasts, profiles } from "@/db/schema";
import { getVoteNotices } from "@/services/votes";
import { notifyNewVotes } from "@/services/notifications";

async function setup(thresholds: number[] | null = [2, 3]) {
  const db = await getDemoDb();
  const tag = randomUUID().slice(0, 8);
  const [show] = await db.insert(podcasts).values({ name: `Show ${tag}`, slug: `show-${tag}` }).returning({ id: podcasts.id });
  const [nominee] = await db.insert(profiles).values({ firstName: "Ada", lastName: "Lovelace", xHandle: `@ada${tag}`, slug: `ada-${tag}`, profileType: "reserved" }).returning({ id: profiles.id });
  const fans: { profileId: string; authId: string | null }[] = [];
  for (let i = 0; i < 4; i++) {
    const authId = i === 3 ? null : randomUUID();
    if (authId) await db.execute(sql`insert into auth.users (id) values (${authId}) on conflict do nothing`);
    const [p] = await db.insert(profiles).values({ firstName: `Fan${i}`, lastName: "F", email: `fan${i}-${tag}@x.test`, slug: `fan${i}-${tag}`, profileType: "user", supabaseUserId: authId }).returning({ id: profiles.id });
    fans.push({ profileId: p.id, authId });
  }
  await db.delete(appConfigs).where(eq(appConfigs.key, "nomination_milestone_thresholds"));
  if (thresholds) await db.insert(appConfigs).values({ key: "nomination_milestone_thresholds", value: JSON.stringify(thresholds) });
  const vote = async (i: number, number: number, referrerCode: string | null = null) => {
    const [row] = await db
      .insert(ns)
      .values({
        podcastId: show.id,
        nomineeProfileId: nominee.id,
        signerId: fans[i].profileId,
        firstName: `Fan${i}`,
        lastName: "F",
        email: `fan${i}-${tag}@x.test`,
        inviteCode: `C${tag.slice(0, 5)}${i}`.toUpperCase(),
        referrerCode,
        signatureNumber: number,
      })
      .returning({ id: ns.id, inviteCode: ns.inviteCode });
    return row;
  };
  return { db, show: show.id, nominee: nominee.id, fans, vote, tag };
}

const milestonesOf = (db: Awaited<ReturnType<typeof getDemoDb>>, nominee: string) =>
  db
    .select({ to: notifications.to, threshold: sql<string>`${notifications.metadata} ->> 'threshold'` })
    .from(notifications)
    .where(and(eq(notifications.type, "NOMINATION_MILESTONE"), sql`${notifications.metadata} ->> 'nominee_profile_id' = ${nominee}`));

test("a notice carries the show, the nominee, the signer's auth user, the referrer and its place on the pair", async () => {
  const { db, show, nominee, fans, vote, tag } = await setup();
  const first = await vote(0, 1);
  const second = await vote(1, 2, first.inviteCode);
  const notices = await getVoteNotices(db, { signatureIds: [second.id] });
  assert.equal(notices.length, 1);
  const n = notices[0];
  assert.equal(n.podcastId, show);
  assert.equal(n.nomineeProfileId, nominee);
  assert.equal(n.podcast.slug, `show-${tag}`);
  assert.equal(n.nominee.slug, `ada-${tag}`);
  assert.equal(n.signer.authUserId, fans[1].authId);
  assert.equal(n.referrerName, "Fan0 F");
  assert.equal(n.rank, 2);
  assert.equal(n.pairTotal, 2);
});

test("a vote writes the signer's NOMINATION_SIGNED row; a signer without a Supabase user gets none", async () => {
  const { db, nominee, fans, vote } = await setup(null);
  const a = await vote(0, 1);
  const b = await vote(3, 2);
  const out = await notifyNewVotes(db, { notices: await getVoteNotices(db, { signatureIds: [a.id, b.id] }) });
  assert.equal(out.signed, 1);
  const rows = await db.select({ to: notifications.to, metadata: notifications.metadata }).from(notifications).where(and(eq(notifications.type, "NOMINATION_SIGNED"), sql`${notifications.metadata} ->> 'nominee_profile_id' = ${nominee}`));
  assert.deepEqual(rows.map((r) => r.to), [fans[0].authId]);
  assert.equal((rows[0].metadata as Record<string, unknown>).guest_name, "Ada Lovelace");
});

test("a batch crosses every threshold its ranks reach once, to every signer with a Supabase user; a re-run adds nothing", async () => {
  const { db, nominee, fans, vote } = await setup([2, 3]);
  const ids = [(await vote(0, 1)).id, (await vote(1, 2)).id, (await vote(2, 3)).id, (await vote(3, 4)).id];
  const notices = await getVoteNotices(db, { signatureIds: ids });
  assert.deepEqual(notices.map((n) => n.rank), [1, 2, 3, 4]);
  const out = await notifyNewVotes(db, { notices });
  assert.deepEqual(out.milestones.map((m) => [m.threshold, m.notified]), [[2, 3], [3, 3]]);
  const linked = fans.filter((f) => f.authId).map((f) => f.authId).sort();
  const rows = await milestonesOf(db, nominee);
  assert.deepEqual(rows.filter((r) => r.threshold === "2").map((r) => r.to).sort(), linked);
  assert.equal(rows.length, 6);
  await notifyNewVotes(db, { notices: notices.filter((n) => n.rank >= 2) });
  assert.equal((await milestonesOf(db, nominee)).length, 6);
});

test("without the config row the default thresholds apply (none below 5 here)", async () => {
  const { db, nominee, vote } = await setup(null);
  const ids = [(await vote(0, 1)).id, (await vote(1, 2)).id];
  const out = await notifyNewVotes(db, { notices: await getVoteNotices(db, { signatureIds: ids }) });
  assert.deepEqual(out.milestones, []);
  assert.equal((await milestonesOf(db, nominee)).length, 0);
});
