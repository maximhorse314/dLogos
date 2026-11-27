import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import confirmEpisode from "@/legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/confirm-episode";
import closePledging from "@/legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/close";

/**
 * THE TWO ADMIN ROUTES P4 ADDS, and both of them are only reachable because R5 moved the pledge
 * admin gate off `profiles.is_admin`. Before that, no human could confirm an episode at all, so
 * no pledge could ever become chargeable.
 *
 * Under `__tests__/pages/…` rather than beside the routes: production `pageExtensions` includes
 * "ts", so a test under `pages/` outside `pages/api/` ships as a route and breaks `next build`
 * (g148, twice on this branch).
 */

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown, message?: string) => ({ success: true, data, message, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

jest.mock("@/admin-legacy/lib/pledging/http", () => ({ requirePledgeAdmin: jest.fn() }));

jest.mock("@/services/appConfig/pledgeGating", () => ({ getPledgeGating: jest.fn() }));

/**
 * The engine (services/pledges, on the Drizzle db), mocked at the modules the routes import. A
 * refusal is an `AppError` with a registry code: a second live confirmation is
 * `episode_already_confirmed`, which the route answers 409 with its own sentence.
 */
jest.mock("@/services/pledges", () => ({ confirmEpisodeForNomination: jest.fn(), revokePledgeRow: jest.fn() }));
jest.mock("@/services/pledges/events", () => ({ insertPledgeEvent: jest.fn() }));
jest.mock("@/services/pledges/notifications", () => ({
  notifyPledgingClosed: jest.fn(),
  resolveRecipientAuthId: jest.fn(),
}));
jest.mock("@/services/pledges/communications", () => ({
  recordPledgeCommunicationSafely: jest.fn(),
  resolvePledgeRecipient: jest.fn(),
  cancelPendingPledgeReminders: jest.fn(),
}));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));

import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { confirmEpisodeForNomination, revokePledgeRow as revokePledge } from "@/services/pledges";
import { insertPledgeEvent } from "@/services/pledges/events";
import { AppError } from "@/lib/errors";
import {
  cancelPendingPledgeReminders,
  recordPledgeCommunicationSafely,
  resolvePledgeRecipient,
} from "@/services/pledges/communications";
import { notifyPledgingClosed, resolveRecipientAuthId } from "@/services/pledges/notifications";

const openPledges = { data: [] as Array<Record<string, unknown>>, error: null as unknown };
/** Rows written to `nomination_pledge_closures`, which is R1's closure FACT (I1). */
const closureInserts: Array<Record<string, unknown>> = [];
/** Set by a test to make the closure write fail, or to make it a 23505 already-closed conflict. */
let closureInsertError: { code: string; message: string } | null = null;
/** The row confirm-episode reads per staged pledge, to build its pre-charge notice. */
let pledgeRowResult: { data: Record<string, unknown> | null; error: unknown } = { data: null, error: null };

function makeServiceClient() {
  return {
    from: jest.fn((table: string) => {
      if (table === "nomination_pledge_closures") {
        return {
          insert: async (values: Record<string, unknown>) => {
            if (closureInsertError) return { error: closureInsertError };
            closureInserts.push(values);
            return { error: null };
          },
        };
      }

      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              in: () => ({
                eq: async () => openPledges,
                is: async () => openPledges,
              }),
              eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
            /**
             * confirm-episode's PER-PLEDGE read: `.select(...).eq("id", pledgeId).maybeSingle()`.
             *
             * The double had no `maybeSingle` at this depth, so that read threw inside the notice
             * loop's own try/catch — which meant the pre-charge notice path was never actually
             * executed by any test in this file, and "still answers 200 when a notice cannot be
             * recorded" passed because the SUPABASE read failed, not because the notice did.
             */
            maybeSingle: async () => pledgeRowResult,
          }),
        }),
      };
    }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  openPledges.data = [];
  openPledges.error = null;
  closureInserts.length = 0;
  closureInsertError = null;
  pledgeRowResult = { data: null, error: null };
  (requirePledgeAdmin as jest.Mock).mockResolvedValue({
    adminEmail: "ops@dlogos.xyz",
    serviceClient: makeServiceClient(),
    adminProfileId: "admin-1",
  });
  (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: true, chargingEnabled: true });
  (confirmEpisodeForNomination as jest.Mock).mockResolvedValue({
    confirmationId: "confirmation-1",
    stagedCount: 2,
    pledgeIds: [],
  });
  (cancelPendingPledgeReminders as jest.Mock).mockResolvedValue(1);
  (insertPledgeEvent as jest.Mock).mockResolvedValue(undefined);
  /**
   * THE RPC'S REAL SUCCESS SHAPE (M4). `revoke_pledge` returns
   * `(revoked, refusal_code, revocation_requested) = (true, NULL, true)` on success
   * (`20260812100404:394`), because the request is recorded whether or not the terminal transition
   * landed. This mock returned `revocationRequested: false`, which is the RPC's ALREADY-CANCELED
   * shape, and that is why no test could catch the close route's ternary being reversed: with the
   * flags mutually exclusive in the fixture, either order produced the same label.
   */
  (revokePledge as jest.Mock).mockResolvedValue({ revoked: true, refusalCode: null, revocationRequested: true });
  (resolvePledgeRecipient as jest.Mock).mockResolvedValue({
    email: "fan@example.com",
    name: "Ada",
    profileId: "profile-1",
  });
  (recordPledgeCommunicationSafely as jest.Mock).mockResolvedValue("enqueued");
  (resolveRecipientAuthId as jest.Mock).mockResolvedValue("auth-1");
  (notifyPledgingClosed as jest.Mock).mockResolvedValue(undefined);
});

function request(nominationKey: string, body: Record<string, unknown>) {
  return createMocks<NextApiRequest, NextApiResponse>({
    method: "POST" as RequestMethod,
    query: { nominationKey },
    body,
  });
}

describe("POST confirm-episode", () => {
  it("confirms and reports what it staged", async () => {
    const { req, res } = request("podcast-1::nominee-1", { episode_url: "https://example.com/ep/1" });

    await confirmEpisode(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData().data).toMatchObject({ confirmation_id: "confirmation-1", staged_count: 2 });
  });

  /**
   * GATED ON CHARGING, matching what the route it replaces already did: it moves no money but it
   * STAGES the charge, and arming the trigger while charging is paused would leave a queue that
   * fires the moment somebody flips the other switch.
   */
  it("refuses with 503 while charging is paused, and confirms nothing", async () => {
    (getPledgeGating as jest.Mock).mockResolvedValue({ savingEnabled: true, chargingEnabled: false });
    const { req, res } = request("podcast-1::nominee-1", { episode_url: "https://example.com/ep/1" });

    await confirmEpisode(req, res);

    expect(res._getStatusCode()).toBe(503);
    expect(confirmEpisodeForNomination).not.toHaveBeenCalled();
  });

  /**
   * A REPEAT CONFIRMATION IS A REFUSAL, not a failure: the fact table admits one LIVE confirmation
   * per nomination. 409 with its own sentence, rather than a 500 that invites the operator to try
   * again against an index that will refuse them every time.
   */
  it("answers 409 when a live confirmation already exists", async () => {
    (confirmEpisodeForNomination as jest.Mock).mockRejectedValue(new AppError("episode_already_confirmed"));
    const { req, res } = request("podcast-1::nominee-1", { episode_url: "https://example.com/ep/1" });

    await confirmEpisode(req, res);

    expect(res._getStatusCode()).toBe(409);
    expect(res._getJSONData().error).toBe("episode_already_confirmed");
  });

  it("rejects a nomination key that is not a grouped key", async () => {
    const { req, res } = request("not-a-grouped-key", { episode_url: "https://example.com/ep/1" });

    await confirmEpisode(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(confirmEpisodeForNomination).not.toHaveBeenCalled();
  });

  it("rejects an episode link that is not a URL, without echoing the schema at the operator", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const { req, res } = request("podcast-1::nominee-1", { episode_url: "not-a-url" });

    await confirmEpisode(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().message).not.toMatch(/zod|episode_url|invalid_string/i);
    expect(warnSpy).toHaveBeenCalledWith("Rejected an episode confirmation:", {
      nominationKey: "podcast-1::nominee-1",
      issues: [expect.stringContaining("episode_url")],
    });
    warnSpy.mockRestore();
  });

  /**
   * ══ THE CONFIRMATION IS DONE BEFORE THE NOTICES RUN. ══ A pre-charge notice that cannot be
   * recorded must not fail the confirmation: re-running the route would then hit the unique index
   * and refuse, leaving the operator unable to complete an action that already landed.
   */
  it("still answers 200 when a pre-charge notice cannot be recorded", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (confirmEpisodeForNomination as jest.Mock).mockResolvedValue({
      confirmationId: "confirmation-1",
      stagedCount: 1,
      pledgeIds: ["pledge-1"],
    });
    pledgeRowResult = { data: { backer_id: "backer-1", total_amount_cents: 5000 }, error: null };
    (resolvePledgeRecipient as jest.Mock).mockRejectedValue(new Error("profile read failed"));
    const { req, res } = request("podcast-1::nominee-1", { episode_url: "https://example.com/ep/1" });

    await confirmEpisode(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(errorSpy).toHaveBeenCalledWith("Episode confirmed but a pre-charge notice was not recorded:", {
      pledgeId: "pledge-1",
      noticeError: expect.any(Error),
    });
    errorSpy.mockRestore();
  });

  /**
   * I5: THE PRE-CHARGE NOTICE IS THE SECOND MANDATORY PATH, and it was the second one missing the
   * `customer_email` fallback — both the third argument AND the column in its own select. This notice
   * is the only warning a backer gets that their card is about to be charged, so a pledge whose
   * backer profile carries no address got no warning at all and the money moved first.
   *
   * `renew.ts`, `reactivate.ts` and `reaffirm.ts` all passed it. The two the review called mandatory
   * were the two that did not.
   */
  it("falls back to the pledge's customer_email when the backer profile has no address", async () => {
    (confirmEpisodeForNomination as jest.Mock).mockResolvedValue({
      confirmationId: "confirmation-1",
      stagedCount: 1,
      pledgeIds: ["pledge-1"],
    });
    pledgeRowResult = {
      data: { backer_id: "backer-1", customer_email: "checkout@example.com", total_amount_cents: 5000 },
      error: null,
    };
    const { req, res } = request("podcast-1::nominee-1", { episode_url: "https://example.com/ep/1" });

    await confirmEpisode(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(resolvePledgeRecipient).toHaveBeenCalledWith(
      expect.anything(),
      "backer-1",
      "checkout@example.com"
    );
    // And the notice really was attempted, which is what the double could not express before.
    expect(recordPledgeCommunicationSafely).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ render: expect.objectContaining({ kind: "pledge_pre_charge_notice" }) })
    );
  });
});

describe("POST close (R1: admin-close is revoke-all)", () => {
  const openPledge = {
    id: "pledge-1",
    backer_id: "profile-1",
    podcast_slug_snapshot: "the-daily",
    total_amount_cents: 2500,
    earmark_cents: 2375,
    recipient_organization_name_snapshot: "Girls Who Code",
    podcast_name_snapshot: "The Daily",
    guest_name_snapshot: "Ada Lovelace",
  };

  it("revokes every open pledge through the same RPC a fan's revocation uses", async () => {
    openPledges.data = [openPledge];
    const { req, res } = request("podcast-1::nominee-1", { reason: "The guest withdrew from the episode." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(revokePledge).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pledgeId: "pledge-1", actorType: "admin" })
    );
    expect(res._getJSONData().data.closed_count).toBe(1);
  });

  /**
   * D9's MANDATORY EMAIL, and R1's suppression of the ordinary revocation receipt. ONE document
   * says both things: pledging is closed AND this pledge is revoked. Two emails about one event
   * reads as a mistake, and either alone leaves a question open.
   */
  it("sends the closure notice and NOT the ordinary revocation receipt", async () => {
    openPledges.data = [openPledge];
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    const kinds = (recordPledgeCommunicationSafely as jest.Mock).mock.calls.map((call) => call[1].render.kind);
    expect(kinds).toEqual(["pledge_pledging_closed"]);
    expect(kinds).not.toContain("pledge_revoked");
  });

  it("carries the admin's reason into both the event and the email", async () => {
    openPledges.data = [openPledge];
    const reason = "The guest withdrew from the episode.";
    const { req, res } = request("podcast-1::nominee-1", { reason });

    await closePledging(req, res);

    expect(insertPledgeEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: "pledge_closed_by_admin",
        payload: expect.objectContaining({ reason }),
      })
    );
    expect((recordPledgeCommunicationSafely as jest.Mock).mock.calls[0][1].render.ctx.closureReason).toBe(reason);
  });

  /**
   * PARTIAL FAILURE IS REPORTED PER PLEDGE. A run that revoked nine of ten has done nine real
   * things, and collapsing that into one 500 would invite the operator to re-run it while telling
   * them nothing about which nine.
   */
  it("reports a per-pledge refusal without failing the whole run", async () => {
    openPledges.data = [openPledge, { ...openPledge, id: "pledge-2" }];
    (revokePledge as jest.Mock)
      // Success carries `revocation_requested: true` as well; only `revoked` separates the outcomes.
      .mockResolvedValueOnce({ revoked: true, refusalCode: null, revocationRequested: true })
      .mockResolvedValueOnce({ revoked: false, refusalCode: "charge_in_flight", revocationRequested: true });
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(200);
    const results = res._getJSONData().data.results;
    expect(results).toHaveLength(2);
    expect(results[1]).toMatchObject({ outcome: "revocation_requested", refusal_code: "charge_in_flight" });
    // Only the terminal revocations are counted as closed.
    expect(res._getJSONData().data.closed_count).toBe(1);
  });

  /**
   * I2: THE CLOSURE EMAIL CLAIMS THE PLEDGE IS REVOKED AND NOTHING WAS CHARGED.
   *
   * On a `charge_in_flight` outcome the second half is not established — money may be moving — so
   * sending it would put a written claim about somebody's money in front of them that we cannot
   * support. Suppressed here and sent by the charge-outcome handler once the race resolves, which is
   * the same seam `cancel-later` documents when it answers 202 and withholds the revocation receipt.
   */
  it("suppresses the closure email when a charge was in flight", async () => {
    openPledges.data = [openPledge];
    (revokePledge as jest.Mock).mockResolvedValue({
      revoked: false,
      refusalCode: "charge_in_flight",
      revocationRequested: true,
    });
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(recordPledgeCommunicationSafely).not.toHaveBeenCalled();
    expect(res._getJSONData().data.results[0]).toMatchObject({
      outcome: "revocation_requested",
      email: "suppressed",
    });
    /**
     * The operator is told, rather than left to infer it from a count that looks like a failure — and
     * the sentence is the IN-FLIGHT one. It used to be the only sentence for every non-revoked
     * outcome, so a flat refusal was also described as "not notified yet because a charge was already
     * in progress. They are emailed when it resolves.", both halves of which were false (I4).
     */
    const message = res._getJSONData().message;
    expect(message).toContain("charge already in progress");
    expect(message).toContain("emailed when it resolves");
  });

  /**
   * THE ASSERTION THAT CATCHES A REVERSED TERNARY. With the mock carrying the RPC's true success
   * shape, both flags are set, so a route testing `revocationRequested` first would label this
   * `revocation_requested` and suppress D9's mandatory email for a pledge that really was revoked.
   */
  it("labels a success `revoked` even though the RPC also reports the request", async () => {
    openPledges.data = [openPledge];
    (revokePledge as jest.Mock).mockResolvedValue({
      revoked: true,
      refusalCode: null,
      revocationRequested: true,
    });
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getJSONData().data.results[0]).toMatchObject({ outcome: "revoked", email: "recorded" });
    expect(recordPledgeCommunicationSafely).toHaveBeenCalled();
  });

  it("suppresses the closure email when the revocation was refused outright", async () => {
    openPledges.data = [openPledge];
    (revokePledge as jest.Mock).mockResolvedValue({
      revoked: false,
      refusalCode: "pledge_not_revocable",
      revocationRequested: false,
    });
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(recordPledgeCommunicationSafely).not.toHaveBeenCalled();
    expect(res._getJSONData().data.closed_count).toBe(0);

    /**
     * I4: A REFUSAL IS NOT AN IN-FLIGHT CHARGE. The message must not promise this backer an email
     * when something resolves, because nothing is resolving and nothing will email them. Nor may it
     * assert "nothing was charged" — this run revoked nothing, so it established nothing about
     * anyone's money.
     */
    const message = res._getJSONData().message;
    expect(message).toContain("could not be revoked");
    expect(message).toContain("have not been notified");
    expect(message).not.toContain("charge already in progress");
    expect(message).not.toContain("emailed when it resolves");
    expect(message).not.toContain("nothing was charged");
  });

  /**
   * I1: THE CLOSURE FACT, which is what makes a close mean anything after the revocations are done.
   *
   * Before it, a successful close was purely retrospective: it revoked what existed and nothing
   * stopped the next pledge on the same pairing landing minutes later. The only existing lever,
   * `page_config.pledge_enabled`, is podcast-WIDE, so using it to close one nomination switched
   * pledging off for every other nominee on the show.
   */
  it("writes the closure fact for the nomination, keyed on the pairing", async () => {
    openPledges.data = [openPledge];
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(closureInserts).toEqual([
      {
        podcast_id: "podcast-1",
        nominee_profile_id: "nominee-1",
        reason: "The show ended.",
        closed_by: "admin-1",
      },
    ]);
    expect(res._getJSONData().data.closure).toBe("recorded");
  });

  /**
   * The case the closure record matters MOST in, and the one that used to be a complete no-op
   * answering 200 "Pledging closed" with nothing written anywhere: nothing to revoke, everything to
   * prevent.
   */
  it("writes the closure fact even when there are no open pledges to revoke", async () => {
    openPledges.data = [];
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(closureInserts).toHaveLength(1);
    expect(res._getJSONData().message).toContain("No open pledges needed revoking");
  });

  /** A show-wide close carries a NULL nominee, which A's predicate treats as covering every one. */
  it("writes a show-wide closure with a null nominee", async () => {
    openPledges.data = [];
    const { req, res } = request("podcast-1::", { reason: "The show ended." });

    await closePledging(req, res);

    expect(closureInserts[0]).toMatchObject({ podcast_id: "podcast-1", nominee_profile_id: null });
  });

  /**
   * Re-running a close is a reasonable thing for an operator to do, because the first run may have
   * left pledges unresolved. A's partial unique index allows one ACTIVE closure per pairing, so the
   * second attempt is a 23505 and it is absorbed rather than reported as a failure — and the sweep
   * still runs.
   */
  it("absorbs a second close as already-closed and still sweeps", async () => {
    openPledges.data = [openPledge];
    closureInsertError = { code: "23505", message: "duplicate key value violates unique constraint" };
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData().data.closure).toBe("already_closed");
    expect(res._getJSONData().message).toContain("already closed");
    expect(revokePledge).toHaveBeenCalled();
  });

  /**
   * THE ONE FAILURE THAT MUST STOP THE RUN. Everything after a revocation is best-effort because it
   * happens after a real write, but revoking every backer while leaving the nomination OPEN is worse
   * than refusing: the operator would be told it worked, and the next pledge would land.
   */
  it("refuses the whole run when the closure fact cannot be written", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    openPledges.data = [openPledge];
    closureInsertError = { code: "42501", message: "permission denied" };
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(500);
    expect(revokePledge).not.toHaveBeenCalled();
    // And it does not claim anything about anyone's money.
    expect(res._getJSONData().message).not.toContain("Nothing was charged");
    expect(errorSpy).toHaveBeenCalledWith("Failed to close pledging for a nomination:", {
      nominationKey: "podcast-1::nominee-1",
      error: { code: "42501", message: "permission denied" },
    });
    errorSpy.mockRestore();
  });

  it("cancels the dormant renewal reminders, which are no longer true", async () => {
    openPledges.data = [openPledge];
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(cancelPendingPledgeReminders).toHaveBeenCalledWith(expect.anything(), "pledge-1", "pledging_closed");
  });

  it("requires a reason, because backers are told it", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const { req, res } = request("podcast-1::nominee-1", { reason: "no" });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(revokePledge).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith("Rejected a pledging closure:", {
      nominationKey: "podcast-1::nominee-1",
      issues: [expect.stringContaining("reason")],
    });
    warnSpy.mockRestore();
  });
});

/**
 * Imp-4: THE IN-APP ROW FOR A CLOSURE.
 *
 * `notifyPledgingClosed` existed with no caller, so a backer whose pledge was administratively closed
 * got the email (if it sent) and nothing in the app. It is cheaper and more reliable than the email,
 * so it must not depend on the email having worked — and it is suppressed on the same rule, because
 * it says both things at once and one of them is not established while a charge is in flight.
 */
describe("the closure's in-app notification", () => {
  const openPledge = {
    id: "pledge-1",
    backer_id: "profile-1",
    podcast_slug_snapshot: "the-daily",
    total_amount_cents: 2500,
    earmark_cents: 2375,
    recipient_organization_name_snapshot: "Girls Who Code",
    podcast_name_snapshot: "The Daily",
    guest_name_snapshot: "Ada Lovelace",
  };

  it("notifies the backer when the revocation landed", async () => {
    openPledges.data = [openPledge];
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(notifyPledgingClosed).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ pledgeId: "pledge-1", recipientAuthId: "auth-1" })
    );
  });

  it("suppresses it on a charge-in-flight outcome, exactly as the email is", async () => {
    openPledges.data = [openPledge];
    (revokePledge as jest.Mock).mockResolvedValue({
      revoked: false,
      refusalCode: "charge_in_flight",
      revocationRequested: true,
    });
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(notifyPledgingClosed).not.toHaveBeenCalled();
  });

  /** ══ THE REVOCATION IS DONE. ══ A notification failure cannot fail the run. */
  it("still answers 200 when the notification throws", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    openPledges.data = [openPledge];
    (notifyPledgingClosed as jest.Mock).mockRejectedValue(new Error("notifications table gone"));
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData().data.closed_count).toBe(1);
    expect(errorSpy).toHaveBeenCalledWith("Pledge closed but the in-app notification failed:", {
      pledgeId: "pledge-1",
      notificationError: expect.any(Error),
    });
    errorSpy.mockRestore();
  });

  /** A backer with no profile has nobody to notify: skipped, not errored. */
  it("skips a pledge with no backer", async () => {
    openPledges.data = [{ ...openPledge, backer_id: null }];
    const { req, res } = request("podcast-1::nominee-1", { reason: "The show ended." });

    await closePledging(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(notifyPledgingClosed).not.toHaveBeenCalled();
  });
});
