// The in-app rows for pledges and boosts (`services/pledges/notifications.ts`), against real
// `notifications` rows (PGlite). Two properties matter beyond the row itself:
//
// - `from` is written as null EXPLICITLY. The column defaults to `auth.uid()`, so omitting it would
//   stamp whichever session inserted the row and a system notification would appear to come from a
//   person.
// - NOTHING HERE THROWS. Each writer runs after an operative act (an affirmation, a revocation, a
//   charge, a paid boost inside a Stripe webhook); a throw would refuse the act or make Stripe retry
//   a payment already recorded. The durable record is elsewhere (the communications outbox, the
//   boost row), so a failure is logged and only a courtesy row is lost.
//
// `message` stays null on every writer: the sentence is rendered from `metadata`, so a stored one
// would be a second copy that can disagree with it. `npm run test:pglite`.
import { before, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { NotificationType } from "@/interfaces/notification";
import { notifyBoostPaid, notifyPledgeAffirmed, notifyPledgeRevoked, resolveRecipientAuthId, type PledgeNotificationArgs } from "@/services/pledges/notifications";
import { createPledgeTestDb, type PledgeTestDb } from "./_pledgeDb";
import { notificationsTo, seedProfile } from "./_notifications";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

async function pledgeArgs(over: Partial<PledgeNotificationArgs> = {}): Promise<PledgeNotificationArgs> {
  const { authId } = await seedProfile(t);
  return {
    pledgeId: randomUUID(),
    recipientAuthId: authId,
    podcastId: randomUUID(),
    podcastSlug: "the-test-show",
    podcastName: "The Test Show",
    nomineeName: "Test Guest",
    totalAmountCents: 2500,
    ...over,
  };
}

/** An auth id with no `auth.users` row: the insert fails on the foreign key. */
const danglingAuthId = () => randomUUID();

describe("pledge notifications: the row that gets written", () => {
  test("writes PLEDGE_AFFIRMED to the backer's auth id, from null, message null, the facts in metadata", async () => {
    const args = await pledgeArgs();
    await notifyPledgeAffirmed(t.db, args);

    const rows = await notificationsTo(t, args.recipientAuthId!);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].type, NotificationType.PLEDGE_AFFIRMED);
    assert.equal(rows[0].severity, "LOW");
    assert.equal(rows[0].from, null);
    assert.equal(rows[0].message, null);
    assert.deepEqual(rows[0].metadata, {
      pledge_id: args.pledgeId,
      podcast_id: args.podcastId,
      podcast_slug: "the-test-show",
      podcast_name: "The Test Show",
      nominee_name: "Test Guest",
      total_amount_cents: 2500,
    });
  });

  test("writes PLEDGE_REVOKED with the same shape", async () => {
    const args = await pledgeArgs();
    await notifyPledgeRevoked(t.db, args);

    const rows = await notificationsTo(t, args.recipientAuthId!);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].type, NotificationType.PLEDGE_REVOKED);
    assert.equal(rows[0].from, null);
    assert.equal((rows[0].metadata as Record<string, unknown>).pledge_id, args.pledgeId);
  });

  // A notification records something that happened; re-resolving the total later would let an old
  // row silently restate a new number.
  test("snapshots the amount rather than pointing at the pledge", async () => {
    const args = await pledgeArgs({ totalAmountCents: 999 });
    await notifyPledgeAffirmed(t.db, args);

    const [row] = await notificationsTo(t, args.recipientAuthId!);
    assert.equal((row.metadata as Record<string, unknown>).total_amount_cents, 999);
  });
});

describe("pledge notifications: a recipient with nowhere to deliver", () => {
  // `notifications.to` references auth.users(id). A wallet-only backer has no row there, and that
  // is a normal outcome, not an error.
  test("skips a backer with no linked auth user, writes nothing and logs nothing", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const args = await pledgeArgs({ recipientAuthId: null });
      await notifyPledgeAffirmed(t.db, args);

      const [{ count }] = await t.rows<{ count: number }>("select count(*)::int as count from notifications where metadata->>'pledge_id' = $1", [args.pledgeId]);
      assert.equal(count, 0);
      assert.equal(errors.mock.callCount(), 0);
    } finally {
      errors.mock.restore();
    }
  });
});

describe("pledge notifications: failure never crosses the seam", () => {
  // The affirmation and the revocation are legally operative acts; neither can be refused because a
  // convenience row did not insert. Logged, not swallowed, and the log names the pledge.
  test("an insert failure resolves, writes nothing, and logs the pledge id", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const args = await pledgeArgs({ recipientAuthId: danglingAuthId() });
      await assert.doesNotReject(notifyPledgeAffirmed(t.db, args));

      assert.equal((await notificationsTo(t, args.recipientAuthId!)).length, 0);
      assert.ok(errors.mock.callCount() > 0);
      assert.match(String(errors.mock.calls[0].arguments[0]), new RegExp(args.pledgeId));
    } finally {
      errors.mock.restore();
    }
  });
});

describe("resolveRecipientAuthId", () => {
  test("returns the linked auth id", async () => {
    const { profileId, authId } = await seedProfile(t);
    assert.equal(await resolveRecipientAuthId(t.db, profileId), authId);
  });

  test("returns null for a profile with no linked auth user", async () => {
    const { profileId } = await seedProfile(t, {}, false);
    assert.equal(await resolveRecipientAuthId(t.db, profileId), null);
  });

  test("returns null for a missing profile", async () => {
    assert.equal(await resolveRecipientAuthId(t.db, randomUUID()), null);
  });

  test("returns null and logs on a read error, because there is still no id to notify", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      assert.equal(await resolveRecipientAuthId(t.db, "not-a-uuid"), null);
      assert.ok(errors.mock.callCount() > 0);
    } finally {
      errors.mock.restore();
    }
  });
});

/**
 * The boost producer sits inside a Stripe webhook: a throw there is a non-2xx and Stripe retries the
 * whole event, so a convenience row could make a successful payment look failed. `nomination_boosts`
 * (written before this runs) is the durable record of the money.
 */
describe("notifyBoostPaid", () => {
  async function paidBoost(over: { linked?: boolean; nominee?: boolean } = {}) {
    const tag = randomUUID().slice(0, 8);
    const podcastId = await t.insert("podcasts", { name: "The Joe Rogan Experience", slug: `jre-${tag}` });
    const booster = await seedProfile(t, {}, over.linked ?? true);
    const nomineeId =
      over.nominee === false ? null : await t.insert("profiles", { slug: `richard-heart-${tag}`, first_name: "Richard", last_name: "Heart", profile_type: "reserved" });
    return {
      tag,
      booster,
      boost: { id: randomUUID(), podcast_id: podcastId, profile_id: booster.profileId, nominee_profile_id: nomineeId, amount_cents: 1500 },
    };
  }

  test("resolves the booster, the show and the nominee, then writes one BOOST_RECORDED row", async () => {
    const { tag, booster, boost } = await paidBoost();
    await notifyBoostPaid(t.db, boost);

    const rows = await notificationsTo(t, booster.authId!);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].type, NotificationType.BOOST_RECORDED);
    assert.equal(rows[0].from, null);
    assert.equal(rows[0].message, null);
    assert.deepEqual(rows[0].metadata, {
      boost_id: boost.id,
      podcast_id: boost.podcast_id,
      podcast_slug: `jre-${tag}`,
      podcast_name: "The Joe Rogan Experience",
      nominee_name: "Richard Heart",
      nominee_profile_id: boost.nominee_profile_id,
      nominee_slug: `richard-heart-${tag}`,
      total_amount_cents: 1500,
    });
  });

  test("writes nothing for an anonymous boost, which has no profile to address", async () => {
    const { booster, boost } = await paidBoost();
    await notifyBoostPaid(t.db, { ...boost, profile_id: null });
    assert.equal((await notificationsTo(t, booster.authId!)).length, 0);
  });

  test("writes nothing when the booster has no auth user, and does not treat it as an error", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const { boost } = await paidBoost({ linked: false });
      await notifyBoostPaid(t.db, boost);
      const [{ count }] = await t.rows<{ count: number }>("select count(*)::int as count from notifications where metadata->>'boost_id' = $1", [boost.id]);
      assert.equal(count, 0);
      assert.equal(errors.mock.callCount(), 0);
    } finally {
      errors.mock.restore();
    }
  });

  // The show is the one fact every sentence and the href are built on; without it the row would be
  // "You boosted ." over a link to nowhere, so nothing is written at all.
  test("writes nothing when the show cannot be resolved", async () => {
    const { booster, boost } = await paidBoost();
    await notifyBoostPaid(t.db, { ...boost, podcast_id: randomUUID() });
    assert.equal((await notificationsTo(t, booster.authId!)).length, 0);
  });

  test("still writes when the nominee cannot be named, since the show carries the row", async () => {
    const { booster, boost } = await paidBoost({ nominee: false });
    await notifyBoostPaid(t.db, boost);

    const rows = await notificationsTo(t, booster.authId!);
    assert.equal(rows.length, 1);
    const metadata = rows[0].metadata as Record<string, unknown>;
    assert.equal(metadata.nominee_name, null);
    assert.equal(metadata.nominee_slug, null);
    assert.equal(metadata.nominee_profile_id, null);
  });

  test("an insert failure resolves and logs", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const { booster, boost } = await paidBoost();
      await t.pg.query("update profiles set supabase_user_id = $1 where id = $2", [danglingAuthId(), booster.profileId]);
      await assert.doesNotReject(notifyBoostPaid(t.db, boost));
      assert.ok(errors.mock.callCount() > 0);
    } finally {
      errors.mock.restore();
    }
  });

  // THE LOAD-BEARING ONE: anything that raises inside the assembly must resolve, or a Stripe
  // webhook returns non-2xx over a payment that already succeeded.
  test("never throws when a lookup inside the assembly raises", async () => {
    const errors = mock.method(console, "error", () => {});
    try {
      const { boost } = await paidBoost();
      await assert.doesNotReject(notifyBoostPaid(t.db, { ...boost, podcast_id: "not-a-uuid" }));
      assert.ok(errors.mock.callCount() > 0);
    } finally {
      errors.mock.restore();
    }
  });
});
