// THE BACKER'S THREE LIFECYCLE WRITES (§6, R3, R4): renew, reactivate, re-affirm, called the way the
// dashboard's Server Actions call them. Each records a fresh consent and then its lifecycle columns,
// both under the state the service validated (re-asserted in each write's own WHERE), so the loser
// of a double submit or of a concurrent revocation matches no row and refuses HONESTLY instead of
// reporting a write it did not perform. The races are staged with fault hooks that run the other
// writer's statement at the exact point it would land. Stops when saving does; never gated on
// charging (nothing here moves money). Moved from services/pledges/__tests__/lifecycle.test.ts and the
// data cases of lib/pledging/__tests__/renewal.test.ts (the pure rules stay there). `npm run test:pglite`.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isAppError } from "@/lib/errors";
import { PLEDGE_MAX_TOTAL_WINDOW_DAYS } from "@/lib/pledging/shared";
import { getFirstConsentConfirmedAt } from "@/services/pledges/consent";
import { reactivatePledge } from "@/services/pledges/reactivatePledge";
import { reaffirmPledge } from "@/services/pledges/reaffirmPledge";
import { renewPledge } from "@/services/pledges/renewPledge";
import type { PledgeWriteContext } from "@/services/pledges/types";
import { createPledgeTestDb, daysFromNow, type PledgeTestDb } from "./_pledgeDb";
import {
  countRows,
  hook,
  installFaultHooks,
  nomination,
  notificationsFor,
  pledge,
  pledgeNow,
  refusalOf,
  stranger,
  switches,
} from "./_pledgeScenario";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
  await installFaultHooks(t);
});

type LifecycleWrite = (db: PledgeTestDb["db"], ctx: PledgeWriteContext) => Promise<unknown>;

/** A pledge of a fresh backer; `as` the backer unless another profile is given. */
async function seed(over: Record<string, unknown> = {}, consent: { consent?: boolean; confirmedAt?: string } = {}) {
  const n = await nomination(t);
  const p = await pledge(t, n, over, consent);
  const run = (write: LifecycleWrite, profileId: string = n.backerId) => write(t.db, { profileId, pledgeId: p.pledgeId, ipAddress: "203.0.113.7", userAgent: "test" });
  return { n, ...p, run };
}

const live = (over: Record<string, unknown> = {}) => ({ expires_at: daysFromNow(10), ...over });
const lapsed = (over: Record<string, unknown> = {}) => ({ status: "expired", conditional_status: "expired", expires_at: daysFromNow(-5), ...over });
const flagged = (over: Record<string, unknown> = {}) => ({ reaffirmation_required_at: daysFromNow(-1), reaffirmation_reason: "card_brand_changed", ...over });

const events = (pledgeId: string) => t.rows<{ event_type: string; payload: Record<string, unknown> }>("select event_type, payload from podcast_pledge_events where pledge_id = $1 order by created_at, ctid", [pledgeId]);

const WRITES: [string, LifecycleWrite, Record<string, unknown>][] = [
  ["renew", renewPledge, live()],
  ["reactivate", reactivatePledge, lapsed()],
  ["reaffirm", reaffirmPledge, flagged(live())],
];

for (const [name, write, shape] of WRITES) {
  describe(`${name}: the gates every lifecycle write shares`, () => {
    /** SAVING, not charging: extending or reopening a window is part of saving a pledge (§5.3). */
    test("refuses pledge_saving_disabled when saving is off, and writes nothing", async () => {
      await switches(t, { saving: false, charging: true });
      const p = await seed(shape);
      const before = await pledgeNow(t, p.pledgeId);
      assert.equal((await refusalOf(p.run(write))).code, "pledge_saving_disabled");
      assert.deepEqual(await pledgeNow(t, p.pledgeId), before);
      assert.equal(await countRows(t, "podcast_pledge_consents", p.pledgeId), 1);
    });

    /** SELF-SCOPE: someone else's pledge is indistinguishable from a missing one, so a guessed id confirms nothing. */
    test("answers someone else's pledge exactly as a missing one, and writes nothing", async () => {
      await switches(t, { charging: false });
      const p = await seed(shape);
      const before = await pledgeNow(t, p.pledgeId);
      assert.equal((await refusalOf(p.run(write, await stranger(t)))).code, "pledge_not_found");
      assert.equal((await refusalOf(write(t.db, { profileId: p.n.backerId, pledgeId: randomUUID(), ipAddress: null, userAgent: null }))).code, "pledge_not_found");
      assert.deepEqual(await pledgeNow(t, p.pledgeId), before);
      assert.equal(await countRows(t, "podcast_pledge_consents", p.pledgeId), 1);
    });
  });
}

describe("renew", () => {
  test("extends the window once, with a fresh consent it points at, and reports the date it wrote", async () => {
    await switches(t, { charging: false });
    const p = await seed(live());
    const result = (await p.run(renewPledge)) as { renewed: boolean; expires_at: string; renewal_count: number };
    const row = await pledgeNow(t, p.pledgeId);
    assert.equal(result.renewed, true);
    assert.equal(result.renewal_count, 1);
    assert.equal(row.renewal_count, 1);
    // The date in the answer is the date that was written, not a recomputation.
    assert.equal(new Date(row.expires_at as string).getTime(), new Date(result.expires_at).getTime());
    assert.ok(new Date(result.expires_at).getTime() > Date.now() + 10 * 86_400_000);
    assert.equal(await countRows(t, "podcast_pledge_consents", p.pledgeId), 2);
    assert.notEqual(row.current_consent_id, p.consentId);
    const renewed = (await events(p.pledgeId)).find((e) => e.event_type === "pledge_renewed");
    assert.equal(renewed?.payload.consent_id, row.current_consent_id);
    assert.equal((await notificationsFor(t, p.pledgeId))[0]?.type, "PLEDGE_RENEWED");
  });

  /** F2: the observed `renewal_count` in the WHERE makes the second of two renewals refuse, not renew twice. */
  test("a second renewal refuses renewal_limit_reached", async () => {
    await switches(t, { charging: false });
    const p = await seed(live());
    await p.run(renewPledge);
    assert.equal((await refusalOf(p.run(renewPledge))).code, "renewal_limit_reached");
    assert.equal((await pledgeNow(t, p.pledgeId)).renewal_count, 1);
  });

  /**
   * THE RACE. Another renewal lands between this one's consent and its window write: the window
   * write matches no row and refuses honestly (the winner already extended the pledge).
   */
  test("loses to a writer that moved the pledge after its consent: renewal_race_lost, window untouched", async () => {
    await switches(t, { charging: false });
    const p = await seed(live());
    const before = await pledgeNow(t, p.pledgeId);
    await hook(t, p.pledgeId, "pointer_moved", `update podcast_pledges set renewal_count = 1 where id = '${p.pledgeId}'`);
    const error = await refusalOf(p.run(renewPledge));
    assert.equal(error.code, "renewal_race_lost");
    const row = await pledgeNow(t, p.pledgeId);
    assert.deepEqual(row.expires_at, before.expires_at);
    assert.equal(error.details?.consentId, row.current_consent_id);
  });

  /**
   * THE CONSENT-SIDE RACE. The consent write applies the same guard to its pointer move, so a pledge
   * that moves before THAT write loses there; a fan cannot act on the difference, so it is the same refusal.
   */
  test("maps the consent write's own lost race to the same refusal, leaving the pointer where it was", async () => {
    await switches(t, { charging: false });
    const p = await seed(live());
    await hook(t, p.pledgeId, "consent_inserted", `update podcast_pledges set renewal_count = 1 where id = '${p.pledgeId}'`);
    assert.equal((await refusalOf(p.run(renewPledge))).code, "renewal_race_lost");
    assert.equal((await pledgeNow(t, p.pledgeId)).current_consent_id, p.consentId);
  });

  test("reports the half-state by code when the window write itself fails (the consent is on file)", async () => {
    await switches(t, { charging: false });
    const p = await seed(live());
    const before = await pledgeNow(t, p.pledgeId);
    await hook(t, p.pledgeId, "pledge_write");
    const error = await refusalOf(p.run(renewPledge));
    assert.equal(error.code, "renewal_window_not_written");
    const row = await pledgeNow(t, p.pledgeId);
    assert.equal(error.details?.consentId, row.current_consent_id);
    assert.deepEqual([row.expires_at, row.renewal_count], [before.expires_at, 0]);
  });

  describe("the refusal ladder", () => {
    const ladder: [string, Record<string, unknown>, string][] = [
      ["not a live conditional", live({ conditional_status: "charged" }), "pledge_not_renewable"],
      ["already renewed", live({ renewal_count: 1 }), "renewal_limit_reached"],
      ["window closed", { expires_at: daysFromNow(-1) }, "pledge_window_closed"],
      ["needs re-affirmation", flagged(live()), "reaffirmation_required"],
      // ORDER IS THE CONTRACT: lapsed AND renewed reports the closed window, the fact that decides what the fan can do.
      ["lapsed and already renewed", { expires_at: daysFromNow(-1), renewal_count: 1 }, "pledge_window_closed"],
    ];
    for (const [label, over, code] of ladder) {
      test(`refuses a pledge that is ${label}: ${code}`, async () => {
        await switches(t, { charging: false });
        const p = await seed(over);
        assert.equal((await refusalOf(p.run(renewPledge))).code, code);
        assert.equal(await countRows(t, "podcast_pledge_consents", p.pledgeId), 1);
      });
    }

    /** R4's anchor: no affirmation on record means nothing to extend. */
    test("refuses first_affirmation_missing when no consent anchors the ceiling", async () => {
      await switches(t, { charging: false });
      const p = await seed(live(), { consent: false });
      assert.equal((await refusalOf(p.run(renewPledge))).code, "first_affirmation_missing");
    });

    /** The ceiling is already reached: a new consent would buy nothing, so it is refused rather than written. */
    test("refuses renewal_would_not_extend when the total window is spent", async () => {
      await switches(t, { charging: false });
      const p = await seed(live(), { confirmedAt: daysFromNow(-PLEDGE_MAX_TOTAL_WINDOW_DAYS) });
      assert.equal((await refusalOf(p.run(renewPledge))).code, "renewal_would_not_extend");
      assert.equal(await countRows(t, "podcast_pledge_consents", p.pledgeId), 1);
    });
  });
});

describe("reactivate", () => {
  test("reopens a lapsed pledge inside its window as (confirmed, active), without spending the renewal", async () => {
    await switches(t, { charging: false });
    const p = await seed(lapsed(), { confirmedAt: daysFromNow(-95) });
    const result = (await p.run(reactivatePledge)) as { reactivated: boolean; expires_at: string; capped_by_total_window: boolean };
    const row = await pledgeNow(t, p.pledgeId);
    assert.equal(result.reactivated, true);
    assert.deepEqual([row.status, row.conditional_status, row.renewal_count, row.cancelled_at], ["confirmed", "active", 0, null]);
    assert.equal(new Date(row.expires_at as string).getTime(), new Date(result.expires_at).getTime());
    // Affirmed 95 days ago: the 180-day ceiling binds before a fresh 90-day window would.
    assert.equal(result.capped_by_total_window, true);
    assert.ok((await events(p.pledgeId)).some((e) => e.event_type === "pledge_reactivated"));
  });

  /**
   * THE PAIR CHECK CANNOT CATCH THIS: it constrains the resulting pair, not the transition, so only
   * the guard stops a reactivation resurrecting a pledge revoked a moment earlier.
   */
  test("never resurrects a pledge revoked after its consent was recorded: reactivation_race_lost", async () => {
    await switches(t, { charging: false });
    const p = await seed(lapsed(), { confirmedAt: daysFromNow(-95) });
    await hook(t, p.pledgeId, "pointer_moved", `update podcast_pledges set status = 'canceled', conditional_status = 'canceled' where id = '${p.pledgeId}'`);
    assert.equal((await refusalOf(p.run(reactivatePledge))).code, "reactivation_race_lost");
    const row = await pledgeNow(t, p.pledgeId);
    assert.deepEqual([row.status, row.conditional_status], ["canceled", "canceled"]);
  });

  const refusals: [string, Record<string, unknown>, string, string][] = [
    ["never lapsed", live(), "pledge_not_reactivatable", daysFromNow(-10)],
    ["past the reactivation window", lapsed({ expires_at: daysFromNow(-40) }), "reactivation_window_closed", daysFromNow(-100)],
    // The one place the 180-day ceiling REFUSES rather than caps.
    ["out of total window", lapsed(), "total_window_exhausted", daysFromNow(-(PLEDGE_MAX_TOTAL_WINDOW_DAYS + 1))],
  ];
  for (const [label, over, code, confirmedAt] of refusals) {
    test(`refuses a pledge that is ${label}: ${code}`, async () => {
      await switches(t, { charging: false });
      const p = await seed(over, { confirmedAt });
      assert.equal((await refusalOf(p.run(reactivatePledge))).code, code);
      assert.equal(await countRows(t, "podcast_pledge_consents", p.pledgeId), 1);
    });
  }
});

describe("reaffirm", () => {
  test("clears the flag and its reason together, and moves neither the window nor the renewal", async () => {
    await switches(t, { charging: false });
    const p = await seed(flagged(live()));
    const before = await pledgeNow(t, p.pledgeId);
    const result = (await p.run(reaffirmPledge)) as { reaffirmed: boolean; expires_at: string };
    const row = await pledgeNow(t, p.pledgeId);
    assert.equal(result.reaffirmed, true);
    assert.equal(new Date(result.expires_at).getTime(), (before.expires_at as Date).getTime());
    assert.deepEqual([row.reaffirmation_required_at, row.reaffirmation_reason], [null, null]);
    assert.deepEqual([row.expires_at, row.renewal_count], [before.expires_at, before.renewal_count]);
    assert.notEqual(row.current_consent_id, p.consentId);
    assert.ok((await events(p.pledgeId)).some((e) => e.event_type === "consent_affirmed" && e.payload.reason === "card_brand_changed"));
  });

  /** The flag must still be set for the write to land, so a concurrent re-affirmation loses. */
  test("refuses reaffirmation_race_lost when another writer cleared the flag first", async () => {
    await switches(t, { charging: false });
    const p = await seed(flagged(live()));
    await hook(t, p.pledgeId, "pointer_moved", `update podcast_pledges set reaffirmation_required_at = null, reaffirmation_reason = null where id = '${p.pledgeId}'`);
    assert.equal((await refusalOf(p.run(reaffirmPledge))).code, "reaffirmation_race_lost");
  });

  /** Nothing outstanding: a second affirmation would move `current_consent_id` for no reason. */
  test("refuses reaffirmation_not_required when nothing needs confirming, and writes nothing", async () => {
    await switches(t, { charging: false });
    const p = await seed(live());
    const before = await pledgeNow(t, p.pledgeId);
    assert.equal((await refusalOf(p.run(reaffirmPledge))).code, "reaffirmation_not_required");
    assert.deepEqual(await pledgeNow(t, p.pledgeId), before);
    assert.equal(await countRows(t, "podcast_pledge_consents", p.pledgeId), 1);
  });

  test("refuses pledge_window_closed for a pledge whose window has closed", async () => {
    await switches(t, { charging: false });
    const p = await seed(flagged({ expires_at: daysFromNow(-1) }));
    assert.equal((await refusalOf(p.run(reaffirmPledge))).code, "pledge_window_closed");
  });
});

describe("getFirstConsentConfirmedAt (R4's anchor)", () => {
  /**
   * THE ANCHOR IS THE EARLIEST AFFIRMATION. The latest would be the renewal itself, and the ceiling
   * would slide forward every time it was applied: the unbounded window the hashed clause forbids.
   */
  test("reads the earliest affirmation, whatever order the consents were written in", async () => {
    const p = await seed(live(), { confirmedAt: daysFromNow(-10) });
    const earliest = daysFromNow(-20);
    for (const confirmedAt of [daysFromNow(-2), earliest]) {
      await t.insert("podcast_pledge_consents", { pledge_id: p.pledgeId, consent_text_version: "2.0", consent_text: "t", consent_text_hash: "h", consent_render_snapshot: {}, confirmed_at: confirmedAt });
    }
    const anchor = await getFirstConsentConfirmedAt(t.db, p.pledgeId);
    assert.equal(new Date(anchor ?? 0).getTime(), new Date(earliest).getTime());
  });

  test("is null, not a default, when there is no affirmed consent", async () => {
    const p = await seed(live(), { consent: false });
    assert.equal(await getFirstConsentConfirmedAt(t.db, p.pledgeId), null);
  });

  /** A failed read never becomes an anchor: it throws, so the renewal does not proceed on a guess. */
  test("a failed read throws instead of yielding an anchor", async () => {
    await assert.rejects(getFirstConsentConfirmedAt(t.db, "not-a-uuid"), (error: unknown) => !isAppError(error));
  });
});
