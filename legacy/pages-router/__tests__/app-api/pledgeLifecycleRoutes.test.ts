/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as renewHandlerRoute from "@/app/api/v2/pledges/[id]/renew/route";
import * as reactivateHandlerRoute from "@/app/api/v2/pledges/[id]/reactivate/route";
import * as reaffirmHandlerRoute from "@/app/api/v2/pledges/[id]/reaffirm/route";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/lib/pledging/http", () => ({ getAuthenticatedProfileId: jest.fn() }));
jest.mock("@/services/appConfig/pledgeGating", () => ({ getPledgeGating: jest.fn() }));

/**
 * `@/lib/pledging/service` IS NOT MOCKED, and two failed attempts are why.
 *
 * A `jest.mock` factory spreading `jest.requireActual("@/lib/pledging/service")` re-enters that module
 * while it is ALREADY mid-load (this test → `renew.ts` → `renewal.ts` → `service.ts` → the factory →
 * `requireActual(service)`), so the moment `service.ts` grew a class declaration near the top the
 * cycle threw "Cannot access 'X' before initialization". This suite passed for exactly as long as it
 * took another track to add one. `jest.spyOn` cannot help either: the TypeScript-to-CJS emit defines
 * exports as non-configurable getters, so redefining one throws "Cannot redefine property".
 *
 * So the REAL `recordPledgeConsent` and the REAL `insertPledgeEvent` run, against the client below.
 * That is more faithful as well as more robust — the consent insert, the pointer move and the event
 * are exercised rather than assumed — and it costs only that the client has to answer three tables.
 * The pointer move is separated from the lifecycle write in `lifecycleUpdates` so the assertions stay
 * about the conditional UPDATE this phase added.
 */

jest.mock("@/lib/pledging/communications", () => {
  const actual = jest.requireActual("@/lib/pledging/communications");
  return {
    ...actual,
    resolvePledgeRecipient: jest.fn(async () => ({
      email: "ada@example.com",
      name: "Ada Lovelace",
      profileId: "profile-1",
    })),
    recordPledgeCommunicationSafely: jest.fn(async () => "enqueued"),
    schedulePledgeWindowCommunications: jest.fn(async () => []),
    cancelPendingPledgeReminders: jest.fn(async () => 4),
  };
});

jest.mock("@/lib/notifications/pledgeNotifications", () => ({
  notifyPledgeRenewed: jest.fn(),
  resolveRecipientAuthId: jest.fn(async () => "auth-1"),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { PLEDGE_MAX_TOTAL_WINDOW_DAYS } from "@/lib/pledging/shared";
import { addDays } from "@/lib/pledging/renewal";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const renewHandler = routeAsPagesHandler(renewHandlerRoute);
const reactivateHandler = routeAsPagesHandler(reactivateHandlerRoute);
const reaffirmHandler = routeAsPagesHandler(reaffirmHandlerRoute);

/**
 * THE THREE LIFECYCLE ROUTES (§6, R3, R4).
 *
 * Every refusal is asserted to carry BOTH envelope slots, because the failure is subtle and this
 * repo has shipped it before: a single-argument `errorResponse` leaves `message` absent, and
 * `hooks/usePledges.ts::fetchJson` then falls back to `error` — so a fan is shown
 * "reaffirmation_required" and the client's own fallback copy can never be reached.
 *
 * The race cases are the reason the WRITE is the only mocked collaborator. They simulate the
 * interleave rather than hoping for one: the conditional UPDATE is told it matched zero rows, which
 * is exactly what PostgREST returns to the loser of a real double-submit.
 */

const PLEDGE_ID = "pledge-1";
const OWNER = "profile-1";

const NOW_MS = Date.parse("2026-09-01T03:00:00.000Z");
const at = (days: number) => new Date(NOW_MS + days * 24 * 60 * 60 * 1000).toISOString();

/** A row complete enough for `buildConsentMaterialFromPledgeRow` to derive a v2 consent from. */
function pledgeRow(over: Record<string, unknown> = {}) {
  return {
    id: PLEDGE_ID,
    backer_id: OWNER,
    podcast_id: "podcast-1",
    status: "confirmed",
    conditional_status: "active",
    total_amount_cents: 2500,
    earmark_cents: 2375,
    fee_cents: 125,
    send_now_amount_cents: 0,
    send_later_amount_cents: 2500,
    split_now_percent: 0,
    split_later_percent: 100,
    recipient_organization_name_snapshot: "Girls Who Code",
    recipient_organization_ein_snapshot: "12-3456789",
    beneficiary_assignment_id: "assign-1",
    consent_render_snapshot: { beneficiary_assignment_id: "assign-1" },
    podcast_name_snapshot: "The Joe Rogan Experience",
    guest_name_snapshot: "Michael Saylor",
    expires_at: at(10),
    renewal_count: 0,
    reaffirmation_required_at: null,
    reaffirmation_reason: null,
    is_public: true,
    customer_email: "ada@example.com",
    created_at: at(-80),
    ...over,
  };
}

interface ClientOptions {
  /** The row the self-scoped read returns. `null` models both "missing" and "someone else's". */
  pledge: Record<string, unknown> | null;
  /** The earliest consent `confirmed_at`, or null for "no affirmation on record". */
  firstConfirmedAt?: string | null;
  /** Rows the conditional UPDATE reports as affected. `[]` is the loser of a race. */
  updateRows?: Array<{ id: string }>;
  updateError?: unknown;
  /** `[]` makes the CONSENT write's own pointer guard lose, raising `PledgeConsentRaceLostError`. */
  pointerRows?: Array<{ id: string }>;
}

function makeClient(options: ClientOptions) {
  /** EVERY update, in order. The pointer move is index 0; the conditional write follows. */
  const updates: Array<{ values: Record<string, unknown>; filters: Array<[string, unknown]> }> = [];
  /** Real consent inserts, so "wrote nothing" is asserted on the write rather than on a mock. */
  const consentInserts: number[] = [];

  const client = {
    from: (table: string) => {
      if (table === "podcast_pledge_events") {
        // `insertPledgeEvent` awaits the insert directly and reads `error`.
        return { insert: async () => ({ error: null }) };
      }

      if (table === "podcast_pledge_consents") {
        const chain: Record<string, unknown> = {};
        const self = () => chain;
        Object.assign(chain, {
          // The read `getFirstConsentConfirmedAt` performs.
          select: self,
          eq: self,
          not: self,
          order: self,
          limit: self,
          maybeSingle: async () =>
            options.firstConfirmedAt === null
              ? { data: null, error: null }
              : { data: { confirmed_at: options.firstConfirmedAt ?? at(-80) }, error: null },
          // The write `recordPledgeConsent` performs.
          insert: () => {
            consentInserts.push(1);
            return {
              select: () => ({ single: async () => ({ data: { id: "consent-2" }, error: null }) }),
            };
          },
        });
        return chain;
      }

      // podcast_pledges: the self-scoped read, then TWO updates (the pointer, then the lifecycle).
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: options.pledge, error: null }),
            }),
          }),
        }),
        update: (values: Record<string, unknown>) => {
          const record = { values, filters: [] as Array<[string, unknown]> };
          updates.push(record);

          /**
           * THE POINTER MOVE ALWAYS SUCCEEDS HERE, and the scoping is the point: `updateError` and
           * `updateRows` describe the LIFECYCLE write, which is what this phase added. The pointer
           * move has its own error class and its own guard (in `recordPledgeConsent`), and letting a
           * shared failure hit it first made the half-state test report
           * `consent_pointer_not_updated` for a case about the lifecycle write.
           */
          const isPointerMove = "current_consent_id" in values;
          const result = isPointerMove
            ? { data: options.pointerRows ?? [{ id: PLEDGE_ID }], error: null }
            : {
                data: options.updateError ? null : (options.updateRows ?? [{ id: PLEDGE_ID }]),
                error: options.updateError ?? null,
              };

          const chain: Record<string, unknown> = {};
          Object.assign(chain, {
            eq: (column: string, value: unknown) => {
              record.filters.push([column, value]);
              return chain;
            },
            not: (column: string, _op: string, value: unknown) => {
              record.filters.push([`not:${column}`, value]);
              return chain;
            },
            select: async () => result,
            /**
             * THENABLE, because the pointer move awaits the filtered chain itself rather than calling
             * `.select()`. It always succeeds: this suite's failure cases are about the conditional
             * lifecycle write, and a pointer failure has its own error class and its own test.
             */
            then: (resolve: (value: { error: unknown }) => unknown) =>
              resolve(result as { error: unknown }),
          });
          return chain;
        },
      };
    },
  };

  /** The conditional lifecycle write, with `recordPledgeConsent`'s pointer move filtered out. */
  const lifecycleUpdates = {
    get length() {
      return updates.filter((u) => !("current_consent_id" in u.values)).length;
    },
    at(index: number) {
      return updates.filter((u) => !("current_consent_id" in u.values))[index];
    },
  };

  return { client, updates: lifecycleUpdates, consentInserts };
}

function invoke(
  handler: (req: NextApiRequest, res: NextApiResponse) => Promise<unknown>,
  query: Record<string, string> = { id: PLEDGE_ID }
) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST" as RequestMethod,
    query,
  });
  return handler(req, res).then(() => ({
    status: res._getStatusCode(),
    body: res._getJSONData(),
  }));
}

/** Every refusal must fill BOTH slots, or the fan reads a developer string. */
function expectEnvelopeRefusal(body: Record<string, unknown>, code: string) {
  expect(body.success).toBe(false);
  expect(body.error).toBe(code);
  expect(typeof body.message).toBe("string");
  expect((body.message as string).length).toBeGreaterThan(20);
  // The developer code must not BE the sentence a fan is shown.
  expect(body.message).not.toBe(code);
}

const ROUTES = [
  ["renew", renewHandler] as const,
  ["reactivate", reactivateHandler] as const,
  ["reaffirm", reaffirmHandler] as const,
];

beforeEach(() => {
  jest.clearAllMocks();
  /**
   * FAKE TIMERS, not a `Date.now` spy. The routes read the clock with `new Date()`, which does NOT
   * route through `Date.now()` — so a spy on the static method left every date comparison running
   * against the real system clock while the fixtures were relative to `NOW_MS`. Five window-closed
   * cases passed as 200s because the "past" dates were still in the future. Modern fake timers
   * replace the constructor too, and microtasks still flush, so the awaits below behave normally.
   */
  jest.useFakeTimers({ now: NOW_MS, doNotFake: ["nextTick", "setImmediate"] });
  (getAuthenticatedProfileId as jest.Mock).mockResolvedValue(OWNER);
  (getPledgeGating as jest.Mock).mockResolvedValue({
    savingEnabled: true,
    chargingEnabled: false,
    communicationsEnabled: true,
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe.each(ROUTES)("%s: the gates every lifecycle route shares", (name, handler) => {
  it("refuses a method it does not serve, with both envelope slots", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { id: PLEDGE_ID },
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(405);
    expectEnvelopeRefusal(res._getJSONData(), "method_not_allowed");
  });

  it("refuses without a pledge id", async () => {
    const { client } = makeClient({ pledge: pledgeRow() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(handler, {});
    expect(status).toBe(400);
    expectEnvelopeRefusal(body, "pledge_id_required");
  });

  /**
   * SAVING, not charging. Extending or reopening a window is part of saving a pledge (§5.3), and
   * none of these three moves money — so gating them on charging would pause them for a reason
   * that does not apply, and leaving them ungated would let a paused platform keep writing consent.
   */
  it("refuses when the saving switch is off, and says nothing was saved", async () => {
    const { client } = makeClient({ pledge: pledgeRow() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);
    (getPledgeGating as jest.Mock).mockResolvedValue({
      savingEnabled: false,
      chargingEnabled: false,
      communicationsEnabled: true,
    });

    const { status, body } = await invoke(handler);
    expect(status).toBe(503);
    expectEnvelopeRefusal(body, "pledge_saving_disabled");
    expect(body.message).toMatch(/nothing was saved/i);
  });

  /**
   * SELF-SCOPE. The read filters on `backer_id`, so someone else's pledge is INDISTINGUISHABLE
   * from a missing one: same code, same sentence, same status. Anything else would confirm that a
   * pledge id exists to a stranger who guessed it.
   */
  it("answers someone else's pledge exactly as it answers a missing one", async () => {
    const { client } = makeClient({ pledge: null });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(handler);
    expect(status).toBe(404);
    expectEnvelopeRefusal(body, "pledge_not_found");
  });

  it("writes nothing when it refuses", async () => {
    const { client, updates, consentInserts } = makeClient({ pledge: null });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    await invoke(handler);
    expect(updates.length).toBe(0);
    expect(consentInserts).toHaveLength(0);
  });
});

describe("renew", () => {
  it("extends the window and reports the new date from what it wrote", async () => {
    const { client, updates } = makeClient({ pledge: pledgeRow() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(renewHandler);

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.renewed).toBe(true);
    expect(body.data.renewal_count).toBe(1);
    // The date in the envelope is the date that was written, not a recomputation.
    expect(updates.at(0)!.values.expires_at).toBe(body.data.expires_at);
    expect(new Date(body.data.expires_at).getTime()).toBeGreaterThan(Date.parse(at(10)));
  });

  /**
   * F2's GUARD, asserted on the QUERY rather than inferred: `renewal_count BETWEEN 0 AND 1` admits
   * both racers of a double renewal, because both read 0 and both write 1. The observed count in
   * the WHERE is what makes the second writer match no row.
   */
  it("re-asserts the validated state in the write's own WHERE", async () => {
    const { client, updates } = makeClient({ pledge: pledgeRow() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    await invoke(renewHandler);

    expect(updates.at(0)!.filters).toEqual(
      expect.arrayContaining([
        ["id", PLEDGE_ID],
        ["status", "confirmed"],
        ["conditional_status", "active"],
        ["renewal_count", 0],
      ])
    );
  });

  /**
   * THE RACE, SIMULATED. Zero affected rows is exactly what PostgREST returns to the loser of a
   * real double-submit, and the loser must refuse HONESTLY rather than report a renewal it did not
   * perform. It must also not advise a retry: the winner already did the thing.
   */
  it("refuses when another writer moved the pledge first, and does not advise a retry", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ pledge: pledgeRow(), updateRows: [] });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(renewHandler);

    expect(status).toBe(409);
    expectEnvelopeRefusal(body, "renewal_race_lost");
    expect(body.message).toMatch(/refresh/i);
    expect(body.message).not.toMatch(/try again|once more/i);
    expect(errorSpy).toHaveBeenCalledWith("Renewal lost a race after its consent was recorded:", {
      pledgeId: PLEDGE_ID,
      consentId: "consent-2",
    });
    errorSpy.mockRestore();
  });

  /**
   * THE CONSENT-SIDE RACE. `recordPledgeConsent` applies the SAME guard to its own pointer move, so
   * a pledge that moves before that write raises `PledgeConsentRaceLostError` — a different class
   * from the lifecycle one, and a fan cannot act on the difference. Both must reach one refusal, and
   * that mapping is exactly what a route forgets: the fall-through is a 500 telling them to try again.
   */
  it("maps the consent write's own lost race to the same refusal", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ pledge: pledgeRow(), pointerRows: [] });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(renewHandler);

    expect(status).toBe(409);
    expectEnvelopeRefusal(body, "renewal_race_lost");
    expect(body.message).toMatch(/refresh/i);
    expect(errorSpy).toHaveBeenCalledWith("Renewal lost a race after its consent was recorded:", {
      pledgeId: PLEDGE_ID,
      consentId: "consent-2",
    });
    errorSpy.mockRestore();
  });

  it("reports the half-state by name when the write itself fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ pledge: pledgeRow(), updateError: { message: "boom" } });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(renewHandler);

    expect(status).toBe(500);
    expectEnvelopeRefusal(body, "renewal_window_not_written");
    // A failed write IS retryable, and the message says so. The opposite of the race above.
    expect(body.message).toMatch(/once more/i);
    expect(errorSpy).toHaveBeenCalledWith("Renewal consent recorded but the window was not written:", {
      pledgeId: PLEDGE_ID,
      consentId: "consent-2",
    });
    errorSpy.mockRestore();
  });

  describe("the refusal ladder", () => {
    it.each([
      ["not a live conditional", { conditional_status: "charged" }, "pledge_not_renewable"],
      ["already renewed", { renewal_count: 1 }, "renewal_limit_reached"],
      ["window closed", { expires_at: at(-1) }, "pledge_window_closed"],
      ["needs re-affirmation", { reaffirmation_required_at: at(-1) }, "reaffirmation_required"],
    ])("refuses a pledge that is %s", async (_label, over, code) => {
      const { client } = makeClient({ pledge: pledgeRow(over) });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

      const { status, body } = await invoke(renewHandler);
      expect(status).toBe(409);
      expectEnvelopeRefusal(body, code);
    });

    /**
     * ORDER IS THE CONTRACT. A pledge that is both lapsed AND already renewed reports the CLOSED
     * WINDOW, because that is the fact determining what the fan can do next.
     */
    it("reports the closed window ahead of the renewal cap when both apply", async () => {
      const { client } = makeClient({ pledge: pledgeRow({ expires_at: at(-1), renewal_count: 1 }) });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

      const { body } = await invoke(renewHandler);
      expect(body.error).toBe("pledge_window_closed");
    });

    /** R4's anchor. No affirmation on record means nothing to extend, so it refuses. */
    it("refuses when no affirmation anchors the ceiling", async () => {
      const { client } = makeClient({ pledge: pledgeRow(), firstConfirmedAt: null });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

      const { status, body } = await invoke(renewHandler);
      expect(status).toBe(409);
      expectEnvelopeRefusal(body, "first_affirmation_missing");
    });

    /**
     * A renewal that adds nothing is refused rather than written: the ceiling has already been
     * reached, so a new consent row would put a second affirmation on file that bought nothing.
     */
    it("refuses a renewal that would not extend the window", async () => {
      const { client } = makeClient({
        pledge: pledgeRow({ expires_at: at(10) }),
        // Affirmed 180 days ago: the ceiling is already behind us.
        firstConfirmedAt: addDays(new Date(NOW_MS).toISOString(), -PLEDGE_MAX_TOTAL_WINDOW_DAYS),
      });
      (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

      const { status, body } = await invoke(renewHandler);
      expect(status).toBe(409);
      expectEnvelopeRefusal(body, "renewal_would_not_extend");
    });
  });
});

describe("reactivate", () => {
  const lapsed = () =>
    pledgeRow({ status: "expired", conditional_status: "expired", expires_at: at(-5) });

  it("reopens a lapsed pledge inside its window", async () => {
    const { client, updates } = makeClient({ pledge: lapsed() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reactivateHandler);

    expect(status).toBe(200);
    expect(body.data.reactivated).toBe(true);
    expect(updates.at(0)!.values.status).toBe("confirmed");
    expect(updates.at(0)!.values.conditional_status).toBe("active");
    // The renewal is NOT spent by reactivation.
    expect(updates.at(0)!.values).not.toHaveProperty("renewal_count");
  });

  /**
   * THE PAIR CHECK CANNOT CATCH THIS: it constrains the resulting PAIR, not the transition, so an
   * unguarded reactivation can resurrect a pledge revoked microseconds earlier onto a pair the
   * constraint admits. The guard is the only thing standing there.
   */
  it("re-asserts the lapsed state in the write's own WHERE", async () => {
    const { client, updates } = makeClient({ pledge: lapsed() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    await invoke(reactivateHandler);

    expect(updates.at(0)!.filters).toEqual(
      expect.arrayContaining([
        ["id", PLEDGE_ID],
        ["status", "expired"],
        ["conditional_status", "expired"],
      ])
    );
  });

  it("refuses when a concurrent writer moved the pledge first", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ pledge: lapsed(), updateRows: [] });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reactivateHandler);
    expect(status).toBe(409);
    expectEnvelopeRefusal(body, "reactivation_race_lost");
    expect(errorSpy).toHaveBeenCalledWith("Reactivation lost a race after its consent was recorded:", {
      pledgeId: PLEDGE_ID,
      consentId: "consent-2",
    });
    errorSpy.mockRestore();
  });

  it.each([
    ["never lapsed", {}, "pledge_not_reactivatable"],
    [
      "past the reactivation window",
      { status: "expired", conditional_status: "expired", expires_at: at(-40) },
      "reactivation_window_closed",
    ],
  ])("refuses a pledge that %s", async (_label, over, code) => {
    const { client } = makeClient({ pledge: pledgeRow(over) });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reactivateHandler);
    expect(status).toBe(409);
    expectEnvelopeRefusal(body, code);
  });

  /** The one place the 180-day ceiling REFUSES rather than caps. */
  it("refuses when the total window is already spent", async () => {
    const { client } = makeClient({
      pledge: lapsed(),
      firstConfirmedAt: addDays(new Date(NOW_MS).toISOString(), -(PLEDGE_MAX_TOTAL_WINDOW_DAYS + 1)),
    });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reactivateHandler);
    expect(status).toBe(409);
    expectEnvelopeRefusal(body, "total_window_exhausted");
  });
});

describe("reaffirm", () => {
  const flagged = () => pledgeRow({ reaffirmation_required_at: at(-1), reaffirmation_reason: "card_brand_changed" });

  it("clears the flag and its reason together, and touches neither the window nor the renewal", async () => {
    const { client, updates } = makeClient({ pledge: flagged() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reaffirmHandler);

    expect(status).toBe(200);
    expect(body.data.reaffirmed).toBe(true);
    expect(body.data.expires_at).toBe(at(10));

    expect(updates.at(0)!.values.reaffirmation_required_at).toBeNull();
    expect(updates.at(0)!.values.reaffirmation_reason).toBeNull();
    // R3: neither of these is the re-affirmation's business.
    expect(updates.at(0)!.values).not.toHaveProperty("expires_at");
    expect(updates.at(0)!.values).not.toHaveProperty("renewal_count");
  });

  /**
   * The flag must still be SET for the write to land, so a concurrent re-affirmation loses rather
   * than filing a second affirmation of terms nobody asked twice about.
   */
  it("requires the flag to still be set in the write's own WHERE", async () => {
    const { client, updates } = makeClient({ pledge: flagged() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    await invoke(reaffirmHandler);

    expect(updates.at(0)!.filters).toEqual(
      expect.arrayContaining([
        ["id", PLEDGE_ID],
        ["status", "confirmed"],
        ["not:reaffirmation_required_at", null],
      ])
    );
  });

  it("refuses when a concurrent writer cleared the flag first", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ pledge: flagged(), updateRows: [] });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reaffirmHandler);
    expect(status).toBe(409);
    expectEnvelopeRefusal(body, "reaffirmation_race_lost");
    expect(errorSpy).toHaveBeenCalledWith("Re-affirmation lost a race after its consent was recorded:", {
      pledgeId: PLEDGE_ID,
      consentId: "consent-2",
    });
    errorSpy.mockRestore();
  });

  /**
   * NO OUTSTANDING REQUIREMENT MEANS NOTHING TO DO, reported as a refusal rather than a cheerful
   * success: a fan landing here from a stale email should learn their pledge is already in order,
   * and writing a second affirmation would move `current_consent_id` for no reason.
   */
  it("refuses when nothing needs confirming again, and writes nothing", async () => {
    const { client, updates, consentInserts } = makeClient({ pledge: pledgeRow() });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reaffirmHandler);

    expect(status).toBe(409);
    expectEnvelopeRefusal(body, "reaffirmation_not_required");
    expect(updates.length).toBe(0);
    expect(consentInserts).toHaveLength(0);
  });

  it("refuses to re-affirm a pledge whose window has already closed", async () => {
    const { client } = makeClient({ pledge: pledgeRow({ reaffirmation_required_at: at(-1), expires_at: at(-1) }) });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);

    const { status, body } = await invoke(reaffirmHandler);
    expect(status).toBe(409);
    expectEnvelopeRefusal(body, "pledge_window_closed");
  });
});
