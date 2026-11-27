import { readFileSync, readdirSync } from "fs";
import { join } from "path";

/**
 * C4(b): AN ANOMALY NOBODY CAN LIST IS NOT AN ANOMALY, IT IS A LOST EVENT.
 *
 * `pledge_unactioned_anomalies` is the one surface that lists pledges needing a human, and its
 * predicate is stateless by design: an event carrying a flag, whose pledge is STILL in the state
 * that made it anomalous. So a payload has to satisfy TWO things to be visible, and the first
 * version of the revoked-then-charged branch satisfied neither:
 *
 *   1. a gate flag — `pledge_state_write_skipped` or `ignored`
 *   2. `observed_status` + `observed_conditional_status`, which the predicate compares against the
 *      pledge's CURRENT pair (absent them it falls back to `pending` / `none`, which a charged
 *      pledge will never match, so the row would be invisible in a second, quieter way)
 *
 * This test reads the predicate out of Track A's migration and asserts the contract that lets a
 * TypeScript payload match it. Both halves are then asserted against the payloads the handlers
 * actually write, in `__tests__/pages/api/v2/stripe/webhook.p4-listeners.test.ts`.
 *
 * The alternative was proposing a third gate flag to Track A. It is not needed: `skipped` is
 * literally true of the revocation, whose `(canceled, canceled)` write never landed.
 */

const MIGRATION = join(
  process.cwd(),
  "supabase/migrations/20260812100304_pledge_reconcile_predicates.sql"
);

function anomaliesPredicateSource(): string {
  const source = readFileSync(MIGRATION, "utf8");
  const at = source.indexOf("FUNCTION public.pledge_unactioned_anomalies");
  expect(at).toBeGreaterThan(-1);
  // To the end of the function body, which is where the next COMMENT ON begins.
  const end = source.indexOf("COMMENT ON FUNCTION public.pledge_unactioned_anomalies", at);
  return source.slice(at, end > at ? end : undefined);
}

describe("the anomalies predicate's payload contract", () => {
  const predicate = anomaliesPredicateSource();

  it("was found, so this suite cannot pass vacuously", () => {
    expect(predicate.length).toBeGreaterThan(400);
    expect(predicate).toContain("podcast_pledge_events");
  });

  /**
   * THE GATE FLAGS ARE A CLOSED SET of exactly two, and this is the assertion that would have
   * caught `anomaly: true`. If a third is ever added in SQL, this fails and the handlers' payloads
   * get to make a deliberate choice rather than inheriting one.
   */
  it("gates on exactly `pledge_state_write_skipped` and `ignored`", () => {
    const flags = Array.from(predicate.matchAll(/payload->>'([a-z_]+)'\)\s*=\s*'true'/g)).map(
      (match) => match[1]
    );

    expect(new Set(flags)).toEqual(new Set(["pledge_state_write_skipped", "ignored"]));
    expect(predicate).not.toContain("payload->>'anomaly'");
  });

  /** And it compares the observed pair against the live one, which is what makes a row self-heal. */
  it("compares observed_status and observed_conditional_status against the pledge's current pair", () => {
    expect(predicate).toContain("observed_status");
    expect(predicate).toContain("observed_conditional_status");
    expect(predicate).toMatch(/p\.status\s+IS NOT DISTINCT FROM/);
    expect(predicate).toMatch(/p\.conditional_status\s+IS NOT DISTINCT FROM/);
  });

  /**
   * A payload with a gate flag but NO observed pair falls to the `pending` / `none` branch. That is
   * correct for the arming refusals it was written for and wrong for anything else, so a handler
   * writing an anomaly about a confirmed pledge MUST carry both keys. Asserted here so the reason
   * is recorded next to the SQL that makes it true.
   */
  it("falls back to pending/none when the observed pair is absent", () => {
    expect(predicate).toMatch(/ELSE\s+p\.status\s*=\s*'pending'\s+AND\s+p\.conditional_status\s*=\s*'none'/);
  });
});

/**
 * C3: THE STALE-RESERVATION PREDICATE CAN SEE A CHARGE WHOSE OUTCOME IS UNKNOWN.
 *
 * `retry.ts` used to settle its reservation on EVERY Stripe failure, including a timeout. That did
 * two things at once: it asserted "no money moved" when nobody knew, and it hid the row from this
 * predicate, whose whole matching rule is `status = 'reserved' AND stripe_intent_id IS NULL`. The
 * route's own 409 branch for an unknown outcome was therefore unreachable.
 */
describe("the stale-reservation predicate's row contract", () => {
  const source = readFileSync(MIGRATION, "utf8");
  const predicate = source.slice(
    source.indexOf("FUNCTION public.pledge_stale_charge_reservations"),
    source.indexOf("COMMENT ON FUNCTION public.pledge_stale_charge_reservations")
  );

  it("was found, so this suite cannot pass vacuously", () => {
    expect(predicate).toContain("podcast_pledge_charge_attempts");
  });

  /**
   * The exact shape an abandoned attempt must be left in. A `failed` status or a bound intent id
   * takes the row out of this list, which is why the unknown-outcome branch must do NEITHER.
   */
  it("matches a reservation left `reserved` with no intent id", () => {
    expect(predicate).toMatch(/a\.status\s*=\s*'reserved'/);
    expect(predicate).toMatch(/a\.stripe_intent_id\s+IS NULL/);
  });

  /** And it marks a conditional charge as human-only, because a replay past 24h is a second charge. */
  it("flags a conditional charge as human_only", () => {
    expect(predicate).toMatch(/a\.purpose\s*=\s*'conditional_charge'/);
    expect(predicate).toContain("human_only");
  });
});

/**
 * C3: TWO EVENTS, ONE IDENTITY — the dedupe index discards the second one silently.
 *
 * `20260408000002_dedupe_webhook_pledge_events.sql` is a UNIQUE index on
 * `(pledge_id, event_type, payload->>'stripe_event_id')` WHERE `payload ? 'stripe_event_id'`, and
 * `insertPledgeEvent` SWALLOWS that 23505 whenever the payload carries the key — deliberately, so a
 * redelivered Stripe event does not write a second copy of the same fact.
 *
 * The cost is that two DIFFERENT facts written in one pass, sharing a pledge, an event type and a
 * stripe event id, are indistinguishable from a redelivery. Two handlers did exactly that, and in
 * both cases the row discarded was the ANOMALY:
 *
 *   - `handleConditionalPaymentSucceeded` wrote the charge and then the revoked-then-charged conflict,
 *     both `later_charge_succeeded`. The lost row was the one saying money was taken after a
 *     revocation and a refund is owed. The only party told was the fan holding the receipt.
 *   - `handleRefundEvent` wrote the refund and then the pair-refusal, both `refund_issued`. The lost
 *     row was the record `20260812100406` conditions dropping `(refunded, none)` on.
 *
 * NINE REVIEW ROUNDS MISSED BOTH, because the behavioural tests assert on `insertPledgeEvent`'s mock
 * calls: the call is made, with exactly the right keys. A MOCKED WRITER CANNOT EXPRESS A UNIQUE
 * INDEX. So this guard reads the source instead, and it is structural for the same reason the union
 * agreement test is: the next handler to write a second event will not remember this.
 *
 * The fix these assert is the no-SQL one: an anomaly payload omits `stripe_event_id` entirely, which
 * puts the row outside the index's partial predicate, and keeps the linkage under
 * `conflict_stripe_event_id` — a key `payload ? 'stripe_event_id'` does not match.
 */

/**
 * DERIVED, NOT LISTED. The first version of this was a hand-kept array, and within one round it had
 * gone wrong in both directions at once: it named `confirm-episode.ts` and `retry.ts`, neither of
 * which writes an event at all, and omitted `lib/pledging/renewal.ts`, `lib/pledging/service.ts` and
 * the admin `charge-later.ts`, which all do. A guard watching the wrong files reports green about
 * code it never read, which is worse than no guard — so the list is a walk of the tree for the call
 * itself.
 *
 * The engine's non-webhook writers (`services/pledges/consent.ts`, `reconcile.ts`, `revokePledge.ts`, …;
 * formerly `lib/pledging/service.ts` and `renewal.ts`) carry no `stripe_event_id`, so the
 * collision rule is vacuous for them by construction. They are still scanned, because the
 * gate-key-and-observed-pair rule applies to EVERY writer of an anomaly, wherever it lives.
 */
function eventWriterFiles(): string[] {
  // legacy/to-port/api/v2: the admin's pledge routes, unserved until ported, still guarded here.
  const roots = ["services/pledges", "lib/pledging", "legacy/to-port/api/v2", "app/api/v2"];
  const found: string[] = [];

  function walk(dir: string) {
    for (const entry of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
      const rel = `${dir}/${entry.name}`;
      // Tests write their own `insertPledgeEvent` assertions; only production callers are writers.
      if (entry.isDirectory()) {
        if (entry.name !== "__tests__") walk(rel);
      } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
        if (readFileSync(join(process.cwd(), rel), "utf8").includes("insertPledgeEvent(")) {
          found.push(rel);
        }
      }
    }
  }

  roots.forEach(walk);
  return found.sort();
}

const EVENT_WRITER_FILES = eventWriterFiles();

interface EventWrite {
  file: string;
  /** The enclosing `function name(` this call sits in, which is the unit the index sees per pass. */
  handler: string;
  /** Byte offset of the call, so two writes can be ordered and the text between them read. */
  offset: number;
  /** Brace depth relative to the handler declaration: 1 is the handler body, deeper is conditional. */
  depth: number;
  eventType: string;
  payload: string;
  source: string;
  handlerAt: number;
}

/**
 * Whether one webhook delivery can execute BOTH writes.
 *
 * The rule: `earlier` cannot reach `later` if a `return` sits between them at a brace depth AT OR
 * ABOVE `earlier`'s own — that is an early return on the very path that reached `earlier`. A `return`
 * DEEPER than `earlier` is inside a further conditional and does not end the pass.
 *
 * That distinction is not decoration, it is the difference between the two shapes in this file:
 *
 *   - `handleInitialPaymentSucceeded`'s anomaly is inside `if (!hasConditionalPortion(pledge))` with
 *     a `return` at the same depth, so it never shares a pass with the ordinary success event that
 *     carries the same event type. A rule that ignored depth would flag it.
 *   - `handleRefundEvent`'s plain refund event sits at the handler's top level, and the `return`s
 *     below it are inside `if (incomingStatus !== "succeeded")`. A succeeded refund walks straight
 *     past them into the pair-refusal branch. A rule that looked for a `return` ANYWHERE between
 *     them would have excluded the pair, and C3(b) is exactly that pair.
 */
function canShareOnePass(earlier: EventWrite, later: EventWrite): boolean {
  const between = earlier.source.slice(earlier.offset, later.offset);

  let depth = earlier.depth;
  for (let i = 0; i < between.length; i += 1) {
    const char = between[i];
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (
      between.startsWith("return", i) &&
      !/[A-Za-z0-9_]/.test(between[i - 1] ?? " ") &&
      !/[A-Za-z0-9_]/.test(between[i + 6] ?? " ") &&
      depth <= earlier.depth
    ) {
      return false;
    }
  }

  return true;
}

/** Every `insertPledgeEvent({...})` call in a file, with the handler that writes it. */
function eventWrites(file: string): EventWrite[] {
  const source = readFileSync(join(process.cwd(), file), "utf8");
  const writes: EventWrite[] = [];

  for (const match of Array.from(source.matchAll(/insertPledgeEvent\(/g))) {
    const at = match.index!;

    /**
     * The nearest `function name(` ABOVE the call. Anonymous callbacks are not function declarations,
     * so a call inside one is attributed to its enclosing named function, which is what the index
     * sees: one webhook delivery, one handler, N rows.
     */
    const before = source.slice(0, at);
    const decls = Array.from(before.matchAll(/function\s+([A-Za-z0-9_]+)\s*\(/g));
    const decl = decls.length > 0 ? decls[decls.length - 1] : undefined;
    const handler = decl ? decl[1] : `${file}:top-level`;
    const handlerAt = decl ? decl.index! : 0;

    /**
     * The argument object, delimited by a BALANCED-PAREN scan from the call's own `(`.
     *
     * A first version searched for the next `});`, which overshoots for any call nested inside an
     * `if` (its closer is more deeply indented) and swallowed the following calls' text — so several
     * distinct writes all read the FIRST `eventType` in the merged slice and the collision report was
     * pure noise. Counting parens is the only way to end where the call ends.
     */
    const open = source.indexOf("(", at);
    let parens = 0;
    let close = open;
    for (let i = open; i < source.length; i += 1) {
      if (source[i] === "(") parens += 1;
      else if (source[i] === ")") {
        parens -= 1;
        if (parens === 0) {
          close = i;
          break;
        }
      }
    }
    const args = source.slice(open, close);

    const eventType = /eventType:\s*"([a-z0-9_]+)"/.exec(args);
    const payloadAt = args.indexOf("payload:");

    /**
     * Brace depth relative to the handler's own declaration. 1 is the handler body; anything deeper
     * is inside a conditional, and that distinction is the whole reachability rule below.
     */
    let depth = 0;
    for (let i = handlerAt; i < at; i += 1) {
      if (source[i] === "{") depth += 1;
      else if (source[i] === "}") depth -= 1;
    }

    writes.push({
      file,
      handler,
      offset: at,
      depth,
      eventType: eventType ? eventType[1] : "<dynamic>",
      payload: payloadAt > -1 ? args.slice(payloadAt) : "",
      source,
      handlerAt,
    });
  }

  return writes;
}

/**
 * `stripe_event_id` as a payload KEY, not as a substring. `conflict_stripe_event_id` contains it, and
 * a substring check would report the fix as the bug it fixes.
 */
function carriesStripeEventIdKey(payload: string): boolean {
  return /(?<![a-z_])stripe_event_id\s*:/.test(payload);
}

/**
 * An anomaly is any payload claiming the pledge row does not match reality.
 *
 * `pledge_state_write_failed` is included even though the SQL predicate does NOT gate on it, and
 * that is the point: a writer using it thinks it has recorded an anomaly, and the row is invisible.
 * Including it here is what turns I7 into a failing test rather than a comment nobody reads — the
 * assertion below then demands the recognised gate key as well.
 */
function claimsAnomaly(payload: string): boolean {
  return (
    /pledge_state_write_skipped\s*:\s*true/.test(payload) ||
    /pledge_state_write_failed\s*:\s*true/.test(payload) ||
    /\bignored\s*:\s*true/.test(payload)
  );
}

/** The two keys `pledge_unactioned_anomalies` actually gates on. */
function carriesRecognisedGateKey(payload: string): boolean {
  return /pledge_state_write_skipped\s*:\s*true/.test(payload) || /\bignored\s*:\s*true/.test(payload);
}

describe("pledge event identity under the webhook dedupe index", () => {
  const writes = EVENT_WRITER_FILES.flatMap(eventWrites);

  it("found the event writers, so this suite cannot pass vacuously", () => {
    expect(writes.length).toBeGreaterThanOrEqual(10);
    expect(new Set(writes.map((w) => w.handler)).size).toBeGreaterThanOrEqual(5);
    // The two handlers C3 named must be among them, or the guard is watching the wrong code.
    expect(writes.map((w) => w.handler)).toContain("conditionalPaymentSucceeded");
    expect(writes.map((w) => w.handler)).toContain("handleRefundEvent");

    /**
     * And the derivation reaches every writer, including the three the hand-kept list omitted. Named
     * explicitly rather than counted, because a count passes while a file is silently missing — which
     * is exactly how the omission survived a round.
     */
    expect(EVENT_WRITER_FILES).toEqual(
      expect.arrayContaining([
        "services/pledges/consent.ts",
        "services/pledges/revokePledge.ts",
        "services/pledges/reconcile.ts",
        "legacy/to-port/api/v2/admin/pledges/[id]/refund.ts",
        "legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/charge-later.ts",
        "legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/close.ts",
        "services/pledges/webhook/paymentIntentFailed.ts",
        "services/pledges/webhook/paymentIntentSucceeded.ts",
        "services/pledges/webhook/refund.ts",
        "services/pledges/webhook/setupIntent.ts",
      ])
    );
    // And does not carry files that write none: a guard reading the wrong files reports green.
    expect(EVENT_WRITER_FILES).not.toContain(
      "legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/confirm-episode.ts"
    );
  });

  it("never writes two events reachable in one pass sharing an event type AND a stripe event id", () => {
    const indexed = writes.filter((w) => carriesStripeEventIdKey(w.payload));
    const collisions: string[] = [];

    for (let i = 0; i < indexed.length; i += 1) {
      for (let j = i + 1; j < indexed.length; j += 1) {
        const earlier = indexed[i];
        const later = indexed[j];

        if (earlier.handler !== later.handler) continue;
        // A dynamic event type may or may not equal its neighbour, so it is compared by the source
        // text of the expression rather than assumed distinct.
        if (earlier.eventType !== later.eventType) continue;
        if (!canShareOnePass(earlier, later)) continue;

        collisions.push(
          `${earlier.handler} writes "${earlier.eventType}" twice with stripe_event_id in one pass`
        );
      }
    }

    // Whichever row lands first wins; the other is swallowed with no error, no log and no row.
    expect(collisions).toEqual([]);
  });

  /**
   * Every anomaly carries the two things `pledge_unactioned_anomalies` needs, wherever it is written.
   * This is the half that generalises: the index only discards a row that shares an identity, but an
   * anomaly with no observed pair is invisible even when it lands, because the predicate then
   * compares against `pending` / `none` and a charged or failed pledge never matches.
   */
  it("gives every anomaly the gate key and the observed pair the predicate compares", () => {
    const anomalies = writes.filter((w) => claimsAnomaly(w.payload));

    // The two C3 named, the admin refund route's producer, the pure-send-now shape, the two ignored
    // refund events, and the revocation-refused decline the pairwise scan above found.
    expect(anomalies.length).toBeGreaterThanOrEqual(6);

    for (const anomaly of anomalies) {
      expect({
        handler: anomaly.handler,
        gated: carriesRecognisedGateKey(anomaly.payload),
        observed:
          /observed_status\s*:/.test(anomaly.payload) &&
          /observed_conditional_status\s*:/.test(anomaly.payload),
      }).toEqual({ handler: anomaly.handler, gated: true, observed: true });
    }
  });

  /**
   * An anomaly that gave up `stripe_event_id` to escape the index must still be traceable to the
   * delivery that produced it, or the fix trades a lost row for a row nobody can place.
   */
  it("keeps the Stripe linkage on every anomaly that had to leave the index", () => {
    const unindexed = writes.filter(
      (w) => w.file.includes("/webhook/") && claimsAnomaly(w.payload) && !carriesStripeEventIdKey(w.payload)
    );

    expect(unindexed.length).toBeGreaterThanOrEqual(3);

    for (const anomaly of unindexed) {
      expect({
        handler: anomaly.handler,
        linked: /conflict_stripe_event_id\s*:/.test(anomaly.payload),
      }).toEqual({ handler: anomaly.handler, linked: true });
    }
  });
});
