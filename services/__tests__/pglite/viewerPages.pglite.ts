// The viewer pages' reads (docs/routes/account-pages.md, "Data path"): the inbox page (`services/notifications`
// `listInbox`, one statement with its assets and unread count) and the backer's pledge reads (`services/pledges`
// `getPledgesDashboard`, `getBackerPledgeDetail`, `getSelectedBackerPledgeDetail`, one wave each) return the bytes the
// base returned (`_oracle/inbox.ts`, `_oracle/pledgesBacker.ts`, frozen from c8695cf4c on 2026-10-21), through PGlite and
// through the live client over the wire; and each runs in ONE wave. A refactor updates the NEW side here, never the
// oracle. `npm run test:pglite`.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { listInbox, type InboxQuery } from "@/services/notifications";
import { getBackerPledgeDetail, getPledgesDashboard, getSelectedBackerPledgeDetail } from "@/services/pledges";
import { isAppError } from "@/lib/errors";
import { listInbox as oldInbox } from "./_oracle/inbox";
import { getPledgesDashboard as oldDashboard, readBackerPledgeDetail as oldDetail } from "./_oracle/pledgesBacker";
import { createPledgeTestDb, daysFromNow, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import { serveOverTcp, type ServedPglite } from "./_wire";

const LATENCY_MS = 40;

let t: PledgeTestDb;
let live: Db;
let served: ServedPglite;
const id = () => randomUUID();
const ids = {
  show: id(),
  other: id(),
  nia: id(),
  ned: id(),
  noSlug: id(),
  fan: id(),
  rival: id(),
  empty: id(),
  wallet: id(),
  orgA: id(),
  orgB: id(),
  fanUser: id(),
  rivalUser: id(),
  emptyUser: id(),
  quiet: id(),
  quietUser: id(),
};
const pledges: Record<string, string> = {};

before(async () => {
  t = await createPledgeTestDb([]);
  const person = (pid: string, over: Record<string, unknown> = {}) => t.insert("profiles", { id: pid, email: `${pid}@x.test`, slug: `p-${pid.slice(0, 8)}`, ...over });
  for (const user of [ids.fanUser, ids.rivalUser, ids.emptyUser, ids.quietUser]) await t.pg.query("insert into auth.users (id, email) values ($1, $2)", [user, `${user}@x.test`]);
  await t.insert("podcasts", { id: ids.show, name: "The Show", slug: "the-show", image_url: "https://cdn.example.com/show.jpg" });
  await t.insert("podcasts", { id: ids.other, name: "Other", slug: "other", image_url: null });
  await person(ids.nia, { first_name: "Nia", last_name: "Nominee", x_handle: "@nia", slug: "nia", image_url: "nia.png" });
  await person(ids.ned, { first_name: "Ned", slug: "ned", image_url: "https://pbs.twimg.com/profile_images/1/ned_normal.jpg" });
  await person(ids.noSlug, { first_name: "No", slug: null });
  await person(ids.fan, { first_name: "Fan", supabase_user_id: ids.fanUser });
  await person(ids.rival, { first_name: "Rival", supabase_user_id: ids.rivalUser });
  await person(ids.empty, { first_name: "Empty", supabase_user_id: ids.emptyUser });
  await person(ids.wallet, { first_name: "Wallet" });
  await person(ids.quiet, { first_name: "Quiet", supabase_user_id: ids.quietUser });
  const org = (oid: string, name: string, active = true) =>
    t.insert("verified_organizations", { id: oid, name, website_url: "https://x.org", display_description: "d", ein: name.slice(0, 9), is_501c3_verified: true, is_active: active, total_raised_cents: name.length });
  await org(ids.orgA, "Org Alpha");
  await org(ids.orgB, "Org Beta Two");
  await org(id(), "Org Gone", false);

  const pledge = (podcast: string, over: Record<string, unknown>) => t.insert("podcast_pledges", pledgeRow(podcast, { recipient_organization_id: ids.orgA, ...over }));
  pledges.oldest = await pledge(ids.show, { backer_id: ids.fan, nominee_profile_id: ids.nia, created_at: daysFromNow(-9) });
  pledges.middle = await pledge(ids.other, { backer_id: ids.fan, nominee_profile_id: ids.ned, created_at: daysFromNow(-5), recipient_organization_id: ids.orgB, is_public: false });
  pledges.newest = await pledge(ids.show, { backer_id: ids.fan, nominee_profile_id: ids.noSlug, created_at: daysFromNow(-1), status: "canceled", conditional_status: "canceled" });
  pledges.handleOnly = await pledge(ids.show, { backer_id: ids.fan, nominee_profile_id: null, x_handle: "@nia", created_at: daysFromNow(-7) });
  pledges.rivals = await pledge(ids.show, { backer_id: ids.rival, nominee_profile_id: ids.nia, created_at: daysFromNow(-2) });
  for (const [pid, n] of [[pledges.oldest, 2], [pledges.newest, 1], [pledges.rivals, 1]] as const) {
    for (let i = 0; i < n; i++) {
      await t.insert("podcast_pledge_transactions", { pledge_id: pid, transaction_type: "send_later_charge", amount_cents: 1000 + i, status: "succeeded", created_at: daysFromNow(-3 + i) });
      await t.insert("podcast_pledge_events", { pledge_id: pid, event_type: i ? "later_charge_succeeded" : "pledge_created", description: i ? null : "Affirmed", created_at: daysFromNow(-4 + i), payload: { i } });
    }
  }

  // `notifications.id` is an identity column: insert without one.
  const note = async (over: Record<string, unknown>) => {
    const row: Record<string, unknown> = { to: ids.fanUser, type: "NOMINATION_SIGNED", message: "m", read: false, metadata: {}, ...over };
    const keys = Object.keys(row);
    const values = keys.map((k) => (k === "metadata" ? JSON.stringify(row[k]) : row[k]));
    await t.pg.query(`insert into notifications (${keys.map((k) => `"${k}"`).join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`, values);
  };
  const at = (minute: number) => `2026-10-01T00:${String(minute).padStart(2, "0")}:00Z`;
  const rows: Record<string, unknown>[] = [
    { type: "NOMINATION_SIGNED", message: "direct", created_at: at(1), metadata: { podcast_id: ids.show, nominee_profile_id: ids.ned } },
    { type: "NOMINATION_MILESTONE", message: "handle", created_at: at(2), read: true, read_at: at(30), metadata: { podcast_id: ids.other, x_handle: "@@NIA " } },
    { type: "NOMINATION_SIGNED", message: "handle unknown", created_at: at(3), metadata: { x_handle: "nobody" } },
    { type: "PLEDGE_CHARGED", message: "pledge", created_at: at(4), metadata: { podcast_id: ids.show, pledge_id: pledges.oldest } },
    { type: "PLEDGE_REVOKED", message: "pledge no nominee", created_at: at(5), metadata: { pledge_id: pledges.handleOnly } },
    { type: "BOOST_RECEIVED", message: "direct wins", created_at: at(7), metadata: { nominee_profile_id: ids.nia, x_handle: "ned", pledge_id: pledges.middle } },
    { type: "NOMINATION_SIGNED", message: "direct malformed", created_at: at(8), metadata: { nominee_profile_id: "null", x_handle: "nia" } },
    { type: "NOMINATION_SIGNED", message: "numbers", created_at: at(10), metadata: { podcast_id: 42, nominee_profile_id: 7 } },
    { type: "EPISODE_COMMENT_REPLY", message: "no assets", created_at: at(11), metadata: null },
    { type: "NOMINATION_SIGNED", message: "array meta", created_at: at(12), metadata: [1, 2] },
    { type: "NOMINATION_SIGNED", message: "show gone", created_at: at(13), read: true, metadata: { podcast_id: id(), nominee_profile_id: ids.noSlug } },
    { type: "NOMINATION_SIGNED", message: "trimmed", created_at: at(14), metadata: { podcast_id: ` ${ids.other} `, nominee_profile_id: ` ${ids.nia}` } },
  ];
  for (const row of rows) await note(row);
  await note({ to: ids.rivalUser, message: "not yours", created_at: at(15) });
  // Malformed ids (not a uuid): the base sent each key set to Postgres whole, so one of them failed that lookup for every
  // row of the page; now each row's key matches nothing on its own. Their own inbox, kept out of the parity pages.
  await note({ to: ids.emptyUser, type: "PLEDGE_CHARGE_FAILED", message: "pledge malformed", created_at: at(16), metadata: { pledge_id: "not-a-uuid", podcast_id: "123" } });
  await note({ to: ids.emptyUser, message: "direct bad id", created_at: at(17), metadata: { nominee_profile_id: "zzz", x_handle: "nia" } });
  await note({ to: ids.emptyUser, message: "fine beside them", created_at: at(18), metadata: { podcast_id: ids.show, nominee_profile_id: ids.ned } });

  served = await serveOverTcp(t.pg, { latencyMs: LATENCY_MS });
  // The app's pool on the transaction pooler (10), so a wave never queues behind a smaller test pool.
  live = connectLive(served.url, { max: 10 });
});

after(async () => {
  await (live as unknown as { $client: Pool } | undefined)?.$client.end();
  await served?.close();
});

const drivers = () => [
  ["pglite", t.db],
  ["wire", live],
] as const;

/** Byte parity: the same JSON, object keys sorted where the old read left their order to the database. */
const bytes = (value: unknown) => JSON.stringify(value);
const sortedKeys = (record: Record<string, unknown>) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
const refusal = (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (isAppError(e) ? e.code : String(e)));

describe("the inbox page", () => {
  const queries = (): Array<[string, InboxQuery]> => [
    ["default", { profileId: ids.fan }],
    ["limit 4", { profileId: ids.fan, limit: 4 }],
    ["unread only", { profileId: ids.fan, unreadOnly: true }],
    ["the rival's", { profileId: ids.rival }],
    ["a profile with no Supabase user", { profileId: ids.wallet }],
    ["a Supabase user with no rows", { profileId: ids.quiet }],
    ["a page past the end", { profileId: ids.rival, cursor: "2000-01-01T00:00:00Z" }],
  ];

  test("every page, with its cursor pages, is byte-identical to the base's, on both drivers", async () => {
    for (const [driver, db] of drivers()) {
      for (const [label, query] of queries()) {
        let cursor: string | null = null;
        for (let page = 0; page < 6; page++) {
          const q: InboxQuery = { ...query, cursor };
          const [now, then] = await Promise.all([listInbox(db, q), oldInbox(db, q)]);
          assert.equal(bytes(now), bytes(then), `${driver}, ${label}, page ${page + 1}`);
          cursor = now.next_cursor;
          if (!cursor) break;
        }
      }
    }
  });

  test("the fixture reaches every asset path (the parity above is not vacuous)", async () => {
    const { notifications } = await listInbox(t.db, { profileId: ids.fan });
    const by = Object.fromEntries(notifications.map((n) => [n.message, n.assets ?? null]));
    assert.equal(by.direct?.nominee_slug, "ned");
    assert.equal(by.direct?.podcast_image, "https://cdn.example.com/show.jpg");
    assert.equal(by.handle?.nominee_slug, "nia");
    assert.equal(by.pledge?.nominee_slug, "nia");
    assert.equal(by["direct wins"]?.nominee_slug, "nia");
    assert.equal(by["no assets"], null);
    assert.equal(by.trimmed?.nominee_slug, "nia");
    assert.equal(notifications.length, 12);
  });

  test("a malformed id costs only its own row's asset (the base dropped that lookup for the whole page)", async () => {
    const { notifications } = await listInbox(t.db, { profileId: ids.empty });
    const by = Object.fromEntries(notifications.map((n) => [n.message, n.assets ?? null]));
    assert.equal(by["pledge malformed"], null);
    assert.equal(by["direct bad id"], null);
    assert.equal(by["fine beside them"]?.nominee_slug, "ned");
    assert.equal(by["fine beside them"]?.podcast_image, "https://cdn.example.com/show.jpg");
    const base = await oldInbox(t.db, { profileId: ids.empty });
    assert.equal(base.notifications.find((n) => n.message === "fine beside them")?.assets ?? null, null);
  });

  test("one statement, one wave", async () => {
    const run = await served.record(() => listInbox(live, { profileId: ids.fan }));
    assert.equal(run.statements.length, 1);
    assert.equal(run.waves, 1);
  });
});

describe("the backer's pledge reads", () => {
  test("a pledge's detail is byte-identical to the base's: own, someone else's, unknown", async () => {
    for (const [driver, db] of drivers()) {
      for (const pid of Object.values(pledges)) {
        const now = await getBackerPledgeDetail(db, { profileId: ids.fan, pledgeId: pid }).catch((e: unknown) => (isAppError(e) ? e.code : e));
        const then = await oldDetail(db, ids.fan, pid).catch((e: unknown) => (isAppError(e) ? e.code : e));
        assert.equal(bytes(now), bytes(then), `${driver}, ${pid}`);
      }
      assert.equal(await refusal(getBackerPledgeDetail(db, { profileId: ids.fan, pledgeId: randomUUID() })), "pledge_not_found");
      assert.equal(await refusal(getBackerPledgeDetail(db, { profileId: ids.fan, pledgeId: pledges.rivals })), "pledge_not_found");
    }
  });

  test("the dashboard is the base's (pledges, directory, slugs) plus the detail of the pledge it opens on", async () => {
    const cases: Array<[string, string, string | null, string | null]> = [
      ["no deep link: the newest", ids.fan, null, pledges.newest],
      ["a deep link to their own pledge", ids.fan, pledges.oldest, pledges.oldest],
      ["a deep link to someone else's: the newest", ids.fan, pledges.rivals, pledges.newest],
      ["a deep link to nothing: the newest", ids.fan, randomUUID(), pledges.newest],
      ["a backer with no pledge", ids.empty, null, null],
    ];
    for (const [driver, db] of drivers()) {
      for (const [label, profileId, selected, opens] of cases) {
        const [now, then] = await Promise.all([getPledgesDashboard(db, { profileId, selected }), oldDashboard(db, { profileId })]);
        assert.equal(bytes(now.pledges), bytes(then.pledges), `${driver}, ${label}: pledges`);
        assert.equal(bytes(now.organizations), bytes(then.organizations), `${driver}, ${label}: directory`);
        assert.equal(bytes(sortedKeys(now.nomineeSlugs)), bytes(sortedKeys(then.nomineeSlugs)), `${driver}, ${label}: slugs`);
        assert.equal(now.selected?.pledge.id ?? null, opens, `${driver}, ${label}: opens on`);
        if (opens) assert.equal(bytes(now.selected), bytes(await oldDetail(db, profileId, opens)), `${driver}, ${label}: its detail`);
        // The list's first row is the pledge it opens on without a deep link (the dashboard's default).
        if (!selected && opens) assert.equal(then.pledges[0]?.id, opens);
      }
    }
    assert.deepEqual(Object.keys((await getPledgesDashboard(t.db, { profileId: ids.fan })).nomineeSlugs).sort(), [ids.nia, ids.ned].sort());
  });

  test("each read is one wave", async () => {
    const detail = await served.record(() => getBackerPledgeDetail(live, { profileId: ids.fan, pledgeId: pledges.oldest }));
    assert.deepEqual([detail.waves, detail.statements.length], [1, 3]);
    const selected = await served.record(() => getSelectedBackerPledgeDetail(live, { profileId: ids.fan, selected: null }));
    assert.deepEqual([selected.waves, selected.statements.length], [1, 3]);
    const dashboard = await served.record(() => getPledgesDashboard(live, { profileId: ids.fan, selected: pledges.oldest }));
    assert.deepEqual([dashboard.waves, dashboard.statements.length], [1, 6]);
    const before = await served.record(() => oldDashboard(live, { profileId: ids.fan }));
    console.info(`[viewer] dashboard waves: base ${before.waves} + the detail action's 2, now ${dashboard.waves}`);
  });
});
