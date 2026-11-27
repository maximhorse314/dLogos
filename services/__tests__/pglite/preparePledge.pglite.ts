// PREPARE A PLEDGE (`services/pledges/preparePledge.ts` `preparePledgeWith`) against real rows and a
// recording Stripe fake: save a card, capture nothing, in the order that is the contract (S5, S6,
// S17). Moved from the mock suite services/pledges/__tests__/preparePledge.test.ts. Refusals are
// asserted by registry code; the envelope (status, sentence, no internals) is the boundary's.
// `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { createPledgeTestDb, type PledgeTestDb } from "./_pledgeDb";
import { isAppError } from "@/lib/errors";
import { preparePledgeWith } from "@/services/pledges/preparePledge";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
  await setConfig("pledge_saving_enabled", "true");
  await setConfig("pledge_default_organization_id", null);
});

type Row = Record<string, unknown>;

async function setConfig(key: string, value: string | null) {
  await t.pg.query("delete from app_configs where key = $1", [key]);
  if (value !== null) await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
}

async function refused(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => isAppError(error) && error.code === code);
}

async function failsRaw(promise: Promise<unknown>) {
  await assert.rejects(promise, (error: unknown) => !isAppError(error));
}

async function withTableGone(table: string, body: () => Promise<void>) {
  await t.pg.exec(`alter table "${table}" rename to "${table}_gone"`);
  try {
    await body();
  } finally {
    await t.pg.exec(`alter table "${table}_gone" rename to "${table}"`);
  }
}

interface CreatedIntent {
  params: { customer?: string; usage?: string; metadata: Record<string, string> };
  options: { idempotencyKey?: string };
  /** What existed at the moment Stripe was called: the ordering contract (S5). */
  draftExisted: boolean;
  reservationExisted: boolean;
}

/** Only what prepare calls; records every call; honours the idempotency key as Stripe does. Never a network. */
function fakeStripe() {
  const log = { created: [] as CreatedIntent[], retrieved: [] as string[], paymentIntents: 0, customersCreated: 0 };
  const byKey = new Map<string, { id: string; client_secret: string }>();
  let failWith: Error | null = null;
  const stripe = {
    customers: {
      retrieve: async (id: string) => ({ id }),
      create: async () => {
        log.customersCreated += 1;
        return { id: `cus_${randomUUID().slice(0, 8)}` };
      },
    },
    setupIntents: {
      create: async (params: CreatedIntent["params"], options: CreatedIntent["options"]) => {
        const [draft] = await t.rows<{ status: string }>("select status from podcast_pledges where id = $1", [params.metadata.pledge_id]);
        const reservations = await t.rows("select 1 from podcast_pledge_charge_attempts where attempt_key = $1 and pledge_id = $2", [options.idempotencyKey, params.metadata.pledge_id]);
        log.created.push({ params, options, draftExisted: draft?.status === "pending", reservationExisted: reservations.length === 1 });
        if (failWith) throw failWith;
        const key = options.idempotencyKey ?? randomUUID();
        const intent = byKey.get(key) ?? { id: `seti_${randomUUID().slice(0, 8)}`, client_secret: `seti_secret_${randomUUID().slice(0, 8)}` };
        byKey.set(key, intent);
        return intent;
      },
      retrieve: async (id: string) => {
        log.retrieved.push(id);
        return Array.from(byKey.values()).find((intent) => intent.id === id) ?? { id, client_secret: null };
      },
    },
    paymentIntents: {
      create: async () => {
        log.paymentIntents += 1;
        throw new Error("prepare never creates a PaymentIntent (D1)");
      },
    },
  } as unknown as Stripe;
  return {
    stripe,
    log,
    fail: (error: Error | null) => {
      failWith = error;
    },
  };
}

type FakeStripe = ReturnType<typeof fakeStripe>;

async function organization() {
  const tag = randomUUID().slice(0, 8);
  const id = await t.insert("verified_organizations", { name: `Cause ${tag}`, website_url: "https://example.org", display_description: "A cause.", ein: tag, is_501c3_verified: true });
  return { id, name: `Cause ${tag}` };
}

async function assign(podcastId: string, nomineeId: string | null, organizationId: string, position = 1) {
  return t.insert("nomination_beneficiaries", { podcast_id: podcastId, nominee_profile_id: nomineeId, organization_id: organizationId, organization_name_snapshot: "Snapshot", position });
}

/** The backer has voted for this nomination (signer_id, unless the row says otherwise). */
async function vote(podcastId: string, nomineeId: string, over: Row) {
  const tag = randomUUID().slice(0, 8);
  await t.insert("nomination_signatures", { podcast_id: podcastId, nominee_profile_id: nomineeId, first_name: "Fan", last_name: "User", email: `sig-${tag}@x.test`, invite_code: tag, ...over });
}

/**
 * A show taking pledges, a nominee with an X handle and a cause of its own, and a backer who voted
 * for it. `voted: false` leaves the vote out; `cause: false` leaves the nominee's own assignment out.
 */
async function nomination({ voted = true, cause = true, pageConfig = { pledge_enabled: true } as Row } = {}) {
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}`, page_config: pageConfig });
  const handle = `guest_${tag}`;
  const nomineeId = await t.insert("profiles", { slug: `guest-${tag}`, x_handle: `@${handle}`, first_name: "Guest", last_name: tag, profile_type: "reserved" });
  const backerId = await t.insert("profiles", { slug: `fan-${tag}`, email: `fan-${tag}@x.test`, first_name: "Fan", last_name: "User", profile_type: "user" });
  const org = await organization();
  const assignmentId = cause ? await assign(podcastId, nomineeId, org.id) : null;
  if (voted) await vote(podcastId, nomineeId, { signer_id: backerId });
  return { podcastId, nomineeId, backerId, handle, slug: `guest-${tag}`, org, assignmentId };
}

type Nomination = Awaited<ReturnType<typeof nomination>>;

/** What the fan's browser sends. */
function body(n: Nomination, over: Row = {}): Row {
  return { total_amount_cents: 2500, attempt_key: randomUUID(), nominee_slug: n.slug, is_public: true, ...over };
}

function prepare(n: Nomination, s: FakeStripe, wire: Row, backer: () => Promise<string | null> = async () => n.backerId) {
  return preparePledgeWith(t.db, s.stripe, { podcastId: n.podcastId, backer, body: wire, ipAddress: null, userAgent: null });
}

async function drafts(n: Nomination): Promise<Row[]> {
  return t.rows<Row>("select * from podcast_pledges where podcast_id = $1", [n.podcastId]);
}

async function attempts(n: Nomination): Promise<Row[]> {
  return t.rows<Row>("select a.* from podcast_pledge_charge_attempts a join podcast_pledges p on p.id = a.pledge_id where p.podcast_id = $1", [n.podcastId]);
}

/** A refused request leaves nothing: no draft, no reservation, no intent, no customer. */
async function nothingWritten(n: Nomination, s: FakeStripe) {
  assert.equal((await drafts(n)).length, 0);
  assert.equal((await attempts(n)).length, 0);
  assert.equal(s.log.created.length, 0);
  assert.equal(s.log.paymentIntents, 0);
  assert.equal(s.log.customersCreated, 0);
}

describe("preparePledge", () => {
  describe("verified pledge ownership", () => {
    test("refuses an unverified identity before any pledge or Stripe write", async () => {
      const n = await nomination();
      const s = fakeStripe();

      await refused(prepare(n, s, body(n), async () => null), "sign_in");
      await nothingWritten(n, s);
    });
  });

  /** P5-R2's vote gate, enumerated: every property it holds is one a reviewer would otherwise take on trust. */
  describe("the vote gate (P5-R2)", () => {
    test("refuses a fan who has not voted, before Stripe, the beneficiary, the draft and the reservation", async () => {
      // An inherited cause: had the beneficiary been read and pinned, a row would appear.
      const n = await nomination({ voted: false, cause: false });
      await assign(n.podcastId, null, n.org.id);
      const s = fakeStripe();

      await refused(prepare(n, s, body(n)), "pledge_vote_required");

      await nothingWritten(n, s);
      const pinned = await t.rows("select 1 from nomination_beneficiaries where podcast_id = $1 and nominee_profile_id = $2", [n.podcastId, n.nomineeId]);
      assert.equal(pinned.length, 0);
    });

    // The request names a slug; the context resolved it to a profile, and the vote gate checks that id.
    test("checks the RESOLVED nominee: a vote for another guest on the show does not count", async () => {
      const n = await nomination({ voted: false });
      const otherGuest = await t.insert("profiles", { slug: `other-${randomUUID().slice(0, 8)}`, profile_type: "reserved" });
      await vote(n.podcastId, otherGuest, { signer_id: n.backerId });
      const s = fakeStripe();

      await refused(prepare(n, s, body(n)), "pledge_vote_required");
    });

    // A fan who voted shallow-signed-in has a signature with no signer_id; their address finds it.
    test("finds a vote on EITHER identity axis: the profile's address, when signer_id is null", async () => {
      const n = await nomination({ voted: false });
      const email = `Mixed-${randomUUID().slice(0, 8)}@X.test`;
      await t.pg.query("update profiles set email = $1 where id = $2", [email, n.backerId]);
      await vote(n.podcastId, n.nomineeId, { signer_id: null, email: email.toLowerCase() });
      const s = fakeStripe();

      const result = await prepare(n, s, body(n));
      assert.equal(result.intent_type, "setup");
    });

    test("admits a fan who has voted and lets the pledge through", async () => {
      const n = await nomination();
      const s = fakeStripe();

      const result = await prepare(n, s, body(n));

      assert.equal(s.log.created.length, 1);
      assert.equal(result.intent_type, "setup");
    });

    // Telling a fan who HAS voted to go and vote is an instruction they cannot follow: a failed read is a 500.
    test("fails raw, not with the vote refusal, when the has-voted read fails", async () => {
      const n = await nomination();
      const s = fakeStripe();
      await withTableGone("nomination_signatures", async () => {
        await failsRaw(prepare(n, s, body(n)));
      });
      assert.equal(s.log.created.length, 0);
    });
  });

  describe("the saving kill-switch", () => {
    test("refuses and touches NOTHING when saving is off, before identity is even asked", async () => {
      const n = await nomination();
      const s = fakeStripe();
      let askedForBacker = false;
      await setConfig("pledge_saving_enabled", "false");
      try {
        await refused(
          prepare(n, s, body(n), async () => {
            askedForBacker = true;
            return n.backerId;
          }),
          "pledge_saving_disabled",
        );
      } finally {
        await setConfig("pledge_saving_enabled", "true");
      }
      assert.equal(askedForBacker, false);
      await nothingWritten(n, s);
    });

    test("fails closed when the switch row is missing", async () => {
      const n = await nomination();
      const s = fakeStripe();
      await setConfig("pledge_saving_enabled", null);
      try {
        await refused(prepare(n, s, body(n)), "pledge_saving_disabled");
      } finally {
        await setConfig("pledge_saving_enabled", "true");
      }
    });

    test("proceeds when saving is on, and does NOT require charging to be on", async () => {
      await setConfig("pledge_charging_enabled", null);
      const n = await nomination();
      const result = await prepare(n, fakeStripe(), body(n));
      assert.equal(result.intent_type, "setup");
    });
  });

  describe("conditional-only (D1)", () => {
    for (const [now, later] of [
      [100, 0],
      [20, 80],
      [50, 50],
    ]) {
      test(`refuses the ${now}/${later} split before any Stripe call`, async () => {
        const n = await nomination();
        const s = fakeStripe();
        await refused(prepare(n, s, body(n, { split_now_percent: now, split_later_percent: later })), "invalid_input");
        await nothingWritten(n, s);
      });
    }

    test("accepts an omitted split and creates a SetupIntent (off-session, setup only, keyed), never a PaymentIntent", async () => {
      const n = await nomination();
      const s = fakeStripe();
      const wire = body(n);

      const result = await prepare(n, s, wire);

      assert.equal(s.log.created.length, 1);
      assert.equal(s.log.paymentIntents, 0);
      const [intent] = s.log.created;
      const [profile] = await t.rows<{ stripe_customer_id: string }>("select stripe_customer_id from profiles where id = $1", [n.backerId]);
      assert.equal(intent.params.customer, profile.stripe_customer_id);
      assert.equal(intent.params.usage, "off_session");
      assert.equal(intent.params.metadata.flow_phase, "setup_only");
      assert.equal(intent.options.idempotencyKey, wire.attempt_key);
      assert.equal(result.intent_type, "setup");
    });

    test("refuses a missing attempt key", async () => {
      const n = await nomination();
      const s = fakeStripe();
      await assert.rejects(
        prepare(n, s, body(n, { attempt_key: undefined })),
        (error: unknown) => isAppError(error) && error.code === "invalid_input" && JSON.stringify(error.details).includes("attempt_key: Required"),
      );
      await nothingWritten(n, s);
    });
  });

  describe("ordering (S5)", () => {
    test("the draft and the reservation exist BEFORE the intent is created", async () => {
      const n = await nomination();
      const s = fakeStripe();

      await prepare(n, s, body(n));

      assert.equal(s.log.created[0].draftExisted, true);
      assert.equal(s.log.created[0].reservationExisted, true);
    });

    test("leaves a saved draft (never a draftless intent) when Stripe fails", async () => {
      const n = await nomination();
      const s = fakeStripe();
      s.fail(new Error("card_declined at Stripe"));

      await failsRaw(prepare(n, s, body(n)));

      // The pledge row exists and is findable; the old order left an intent nothing pointed at.
      const rows = await drafts(n);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].status, "pending");
    });

    test("sets metadata.pledge_id at CREATION, so the webhook can match without a follow-up write", async () => {
      const n = await nomination();
      const s = fakeStripe();

      const result = await prepare(n, s, body(n));

      assert.equal(s.log.created[0].params.metadata.pledge_id, result.pledge_id);
    });

    test("binds the intent to both the reservation and the draft", async () => {
      const n = await nomination();
      const s = fakeStripe();

      const result = await prepare(n, s, body(n));

      const [pledge] = await drafts(n);
      const [attempt] = await attempts(n);
      assert.ok(String(pledge.stripe_setup_intent_id).startsWith("seti_"));
      assert.equal(attempt.stripe_intent_id, pledge.stripe_setup_intent_id);
      assert.equal(attempt.pledge_id, result.pledge_id);
      assert.equal(attempt.purpose, "setup");
    });
  });

  describe("idempotency (S6, S17)", () => {
    test("creates ONE Stripe intent when the same attempt key is submitted twice", async () => {
      const n = await nomination();
      const s = fakeStripe();
      const wire = body(n);

      const first = await prepare(n, s, wire);
      const second = await prepare(n, s, wire);

      assert.equal(s.log.created.length, 1);
      assert.deepEqual(s.log.retrieved, [(await drafts(n))[0].stripe_setup_intent_id]);
      // Same secret both times, so the client resumes the very same card entry.
      assert.equal(second.client_secret, first.client_secret);
      assert.equal(second.pledge_id, first.pledge_id);
    });

    // The crash-recovery case, and why the Stripe idempotency key is passed although a reservation
    // exists: the key was claimed but the intent id never recorded, so only Stripe can say whether it
    // made one. Retrying with the same key lets it answer.
    test("retries through Stripe's own idempotency when a reservation was claimed but never bound", async () => {
      const n = await nomination();
      const s = fakeStripe();
      const wire = body(n);
      s.fail(new Error("socket hang up"));
      await failsRaw(prepare(n, s, wire));
      const [unbound] = await attempts(n);
      assert.equal(unbound.stripe_intent_id, null);

      s.fail(null);
      const result = await prepare(n, s, wire);

      assert.deepEqual(s.log.retrieved, []);
      assert.equal(s.log.created.length, 2);
      assert.equal(s.log.created[1].options.idempotencyKey, wire.attempt_key);
      assert.ok(result.client_secret);
      assert.ok((await attempts(n))[0].stripe_intent_id);
    });

    test("reserves against the pledge id from OUR draft, never from the request body", async () => {
      const n = await nomination();
      const s = fakeStripe();

      const result = await prepare(n, s, body(n, { pledge_id: randomUUID() }));

      const [attempt] = await attempts(n);
      assert.equal(attempt.pledge_id, result.pledge_id);
    });

    test("surfaces a refused reservation (the key held by another pledge) as a failure rather than charging on", async () => {
      const n = await nomination();
      const other = await nomination();
      const s = fakeStripe();
      const wire = body(n);
      await prepare(other, s, { ...body(other), attempt_key: wire.attempt_key });
      const created = s.log.created.length;

      await failsRaw(prepare(n, s, wire));
      assert.equal(s.log.created.length, created);
    });
  });

  /** D4: where the earmarked money goes is not an input. */
  describe("the beneficiary is the server's to decide", () => {
    test("resolves it from the nomination and ignores a recipient the client sends", async () => {
      const n = await nomination();
      const stranger = await organization();
      const s = fakeStripe();

      await prepare(n, s, body(n, { recipient_organization_id: stranger.id }));

      const [pledge] = await drafts(n);
      assert.equal(pledge.recipient_organization_id, n.org.id);
      assert.equal(pledge.beneficiary_assignment_id, n.assignmentId);
      const { metadata } = s.log.created[0].params;
      assert.equal(metadata.recipient_organization_id, n.org.id);
      assert.equal(metadata.beneficiary_assignment_id, n.assignmentId);
    });

    // An inherited cause has no assignment id until the draft pins it: the id Stripe carries is the draft's.
    test("carries the draft's pinned assignment id into the metadata for an inherited beneficiary", async () => {
      const n = await nomination({ cause: false });
      const showRow = await assign(n.podcastId, null, n.org.id);
      const s = fakeStripe();

      await prepare(n, s, body(n));

      const [pledge] = await drafts(n);
      assert.ok(pledge.beneficiary_assignment_id);
      assert.notEqual(pledge.beneficiary_assignment_id, showRow);
      assert.equal(s.log.created[0].params.metadata.beneficiary_assignment_id, pledge.beneficiary_assignment_id);
    });

    /**
     * RESTATED IN P5: a nominee-less ("podcast-level") pledge used to resolve the show's default.
     * P5-R2's gate makes that unreachable here (every pledge surface is per-nomination, and a vote
     * gate has nothing to check without one), so it now refuses.
     */
    test("refuses a nominee-less pledge before it reads a beneficiary", async () => {
      const n = await nomination();
      const s = fakeStripe();

      await refused(prepare(n, s, body(n, { nominee_slug: undefined })), "pledge_nominee_required");
      await nothingWritten(n, s);
    });

    // It needs the RESOLVED nominee: parallelised with the context read, it would resolve the show's tier.
    test("resolves the nominee's own beneficiary, not the show's default", async () => {
      const n = await nomination();
      const showDefault = await organization();
      await assign(n.podcastId, null, showDefault.id);
      const s = fakeStripe();

      await prepare(n, s, body(n));

      assert.equal((await drafts(n))[0].recipient_organization_id, n.org.id);
    });

    test("pledges to the beneficiary the fan picked, when it is one of the nomination's", async () => {
      const n = await nomination();
      const second = await organization();
      const secondRow = await assign(n.podcastId, n.nomineeId, second.id, 2);
      const s = fakeStripe();

      await prepare(n, s, body(n, { beneficiary_organization_id: second.id }));

      const [pledge] = await drafts(n);
      assert.equal(pledge.recipient_organization_id, second.id);
      assert.equal(pledge.beneficiary_assignment_id, secondRow);
      assert.equal(s.log.created[0].params.metadata.recipient_organization_id, second.id);
    });

    test("refuses a beneficiary that is not one of the nomination's, rather than swapping in the primary", async () => {
      const n = await nomination();
      const s = fakeStripe();

      await refused(prepare(n, s, body(n, { beneficiary_organization_id: randomUUID() })), "pledge_beneficiary_not_offered");
      assert.equal((await drafts(n)).length, 0);
      assert.equal(s.log.created.length, 0);
    });

    // No card is set up for a pledge that has nowhere to send its earmark.
    test("refuses a nomination with no usable beneficiary as pledge_no_beneficiary", async () => {
      const n = await nomination({ cause: false });
      const s = fakeStripe();

      await refused(prepare(n, s, body(n)), "pledge_no_beneficiary");
      await nothingWritten(n, s);
    });
  });

  // O1. The amount is the one number the fan chose, so it gets its own refusal.
  describe("amount bounds (O1)", () => {
    for (const [label, amount] of [
      ["below the floor", 99],
      ["above the ceiling", 25_000_001],
    ] as const) {
      test(`refuses an amount ${label} before any Stripe call`, async () => {
        const n = await nomination();
        const s = fakeStripe();
        await refused(prepare(n, s, body(n, { total_amount_cents: amount })), "pledge_amount_out_of_range");
        await nothingWritten(n, s);
      });
    }

    test("accepts a five-figure pledge the old $1,000 ceiling refused", async () => {
      const n = await nomination();
      await prepare(n, fakeStripe(), body(n, { total_amount_cents: 100_001 }));
      assert.equal((await drafts(n))[0].total_amount_cents, 100_001);
    });

    // A stale or broken client, not something a fan corrects by typing a different number.
    test("keeps the generic refusal for a non-amount schema failure", async () => {
      const n = await nomination();
      await refused(prepare(n, fakeStripe(), body(n, { attempt_key: "not-a-uuid" })), "invalid_input");
    });
  });

  // O3. The toggle reaches the draft and the intent.
  describe("anonymity (O3)", () => {
    for (const isPublic of [true, false]) {
      test(`threads is_public=${isPublic} to the draft and the intent`, async () => {
        const n = await nomination();
        const s = fakeStripe();
        await prepare(n, s, body(n, { is_public: isPublic }));
        assert.equal((await drafts(n))[0].is_public, isPublic);
        assert.equal(s.log.created[0].params.metadata.is_public, String(isPublic));
      });
    }

    test("defaults to public when the client omits it", async () => {
      const n = await nomination();
      await prepare(n, fakeStripe(), body(n, { is_public: undefined }));
      assert.equal((await drafts(n))[0].is_public, true);
    });
  });

  // The client renders the operative sentence instead of composing it a second time.
  test("returns the server's own consent text with the prepared intent", async () => {
    const n = await nomination();

    const result = await prepare(n, fakeStripe(), body(n));

    const [pledge] = await drafts(n);
    assert.equal(result.consent_text, pledge.consent_text_snapshot);
    assert.match(result.consent_text ?? "", /\$25\.00/);
  });

  describe("identity (S9)", () => {
    test("writes the resolved nominee profile id and handle to the draft", async () => {
      const n = await nomination();
      await prepare(n, fakeStripe(), body(n));
      const [pledge] = await drafts(n);
      assert.equal(pledge.nominee_profile_id, n.nomineeId);
      assert.equal(pledge.x_handle, `@${n.handle}`);
    });

    test("supports an X-less nominee (named by slug: profile id present, handle null)", async () => {
      const n = await nomination();
      const slug = `jamie-lee-curtis-${randomUUID().slice(0, 6)}`;
      await t.pg.query("update profiles set x_handle = null, slug = $1 where id = $2", [slug, n.nomineeId]);

      await prepare(n, fakeStripe(), body(n, { nominee_slug: slug }));

      const [pledge] = await drafts(n);
      assert.equal(pledge.nominee_profile_id, n.nomineeId);
      assert.equal(pledge.x_handle, null);
    });
  });

  /**
   * DETERMINISTIC refusals: retrying gives the identical answer every time, so none may collapse
   * into a 500 "please try again".
   */
  describe("deterministic refusals", () => {
    test("pledging switched off for the show", async () => {
      const n = await nomination({ pageConfig: { pledge_enabled: false } });
      const s = fakeStripe();
      await refused(prepare(n, s, body(n)), "pledge_not_enabled_for_podcast");
      await nothingWritten(n, s);
    });

    test("an unknown podcast", async () => {
      const n = await nomination();
      const s = fakeStripe();
      await refused(preparePledgeWith(t.db, s.stripe, { podcastId: randomUUID(), backer: async () => n.backerId, body: body(n), ipAddress: null, userAgent: null }), "podcast_not_found");
      assert.equal(s.log.created.length, 0);
    });

    test("an unresolvable nominee", async () => {
      const n = await nomination();
      const s = fakeStripe();
      await refused(prepare(n, s, body(n, { nominee_slug: `ghost-${randomUUID()}` })), "nominee_not_found");
      await nothingWritten(n, s);
    });

    test("a genuinely unexpected failure stays raw (the boundary answers it as a 500)", async () => {
      const n = await nomination();
      const s = fakeStripe();
      await withTableGone("podcast_nomination_metadata", async () => {
        await failsRaw(prepare(n, s, body(n)));
      });
      await nothingWritten(n, s);
    });
  });
});
