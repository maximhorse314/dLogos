// `services/notifications` against real SQL (PGlite, demo fixtures plus rows written here): the
// inbox is scoped to the profile's Supabase user, pages by created_at, counts unread on the first
// page, marks read only the fan's own rows, and attaches decorative assets. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { notifications, profiles } from "@/db/schema";
import { countUnread, listInbox, markAllRead, markRead } from "@/services/notifications";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const people = (FIXTURES.profiles as Row[]).filter((p) => p.profile_type !== "reserved");
const podcast = (FIXTURES.podcasts as Row[])[0];
const FAN_USER = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_USER = "aaaaaaaa-0000-4000-8000-000000000002";

async function setup() {
  const db = await getDemoDb();
  const [fan, other, nominee] = people;
  await db.update(profiles).set({ supabaseUserId: FAN_USER }).where(eq(profiles.id, String(fan.id)));
  await db.update(profiles).set({ supabaseUserId: OTHER_USER }).where(eq(profiles.id, String(other.id)));
  await db.execute(sql`insert into auth.users (id) values (${FAN_USER}), (${OTHER_USER}) on conflict do nothing`);
  await db.delete(notifications);
  const at = (minute: number) => `2026-10-01T00:${String(minute).padStart(2, "0")}:00Z`;
  await db.insert(notifications).values([
    { to: FAN_USER, type: "NOMINATION_SIGNED", message: "a", createdAt: at(1), read: false, metadata: { podcast_id: podcast.id, nominee_profile_id: nominee.id } },
    { to: FAN_USER, type: "NOMINATION_SIGNED", message: "b", createdAt: at(2), read: true, metadata: {} },
    { to: FAN_USER, type: "NOMINATION_SIGNED", message: "c", createdAt: at(3), read: false, metadata: {} },
    { to: OTHER_USER, type: "NOMINATION_SIGNED", message: "not yours", createdAt: at(4), read: false, metadata: {} },
  ]);
  return { db, fanId: String(fan.id), otherId: String(other.id), nominee, walletOnlyId: String(people[3].id) };
}

test("the inbox is the profile's Supabase user's rows, newest first, paged, with the unread count on page 1", async () => {
  const { db, fanId, nominee } = await setup();
  const first = await listInbox(db, { profileId: fanId, limit: 2 });
  assert.deepEqual(first.notifications.map((n) => n.message), ["c", "b"]);
  assert.equal(first.unread_count, 2);
  assert.ok(first.next_cursor);
  const second = await listInbox(db, { profileId: fanId, limit: 2, cursor: first.next_cursor });
  assert.deepEqual(second.notifications.map((n) => n.message), ["a"]);
  assert.equal(second.unread_count, null);
  assert.equal(second.next_cursor, null);
  const enriched = second.notifications[0];
  assert.equal(enriched.assets?.nominee_slug, nominee.slug ?? null);
  assert.deepEqual((await listInbox(db, { profileId: fanId, unreadOnly: true })).notifications.map((n) => n.message), ["c", "a"]);
});

test("a profile with no Supabase user has an empty inbox", async () => {
  const { db, walletOnlyId } = await setup();
  assert.deepEqual(await listInbox(db, { profileId: walletOnlyId }), { notifications: [], unread_count: 0, next_cursor: null });
  assert.equal(await countUnread(db, { profileId: walletOnlyId }), 0);
});

test("mark read touches only the fan's own rows; mark all read clears their unread", async () => {
  const { db, fanId, otherId } = await setup();
  const [theirs] = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.to, OTHER_USER));
  await assert.rejects(markRead(db, { profileId: fanId, id: theirs.id }), { code: "not_found" });
  const [mine] = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.message, "c"));
  assert.deepEqual(await markRead(db, { profileId: fanId, id: mine.id }), { id: mine.id, read: true });
  assert.equal(await countUnread(db, { profileId: fanId }), 1);
  assert.deepEqual(await markAllRead(db, { profileId: fanId }), { updated_count: 1 });
  assert.equal(await countUnread(db, { profileId: fanId }), 0);
  assert.equal(await countUnread(db, { profileId: otherId }), 1);
});
