import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/pledges/observability";

/**
 * The reconcile read (R6). The assertion that carries this route is the one about
 * `unavailable`: on an observability page an empty list means "nothing needs a
 * human", and a predicate that failed to read produces exactly the same empty
 * list. If those two are indistinguishable the page reports all-clear while
 * broken, which is worse than not having the page.
 */

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(),
}));

import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

const mockRequireAdmin = requireAdmin as jest.Mock;

/** Shapes match the RETURNS TABLE lists in 20260812100304, not a guess at them. */
const STALE = {
  attempt_id: "a1",
  pledge_id: "p1",
  purpose: "conditional_charge",
  human_only: true,
  reserved_at: "2026-08-01T00:00:00.000Z",
  age_hours: 48,
};
const SETUP_STALE = {
  attempt_id: "a2",
  pledge_id: "p2",
  purpose: "setup",
  human_only: false,
  reserved_at: "2026-08-01T00:00:00.000Z",
  age_hours: 30,
};
const ANOMALY = { event_id: "e1", pledge_id: "p3", event_type: "payment_ignored", flag: "ignored" };
const MISSING = { consent_id: "c1", pledge_id: "p4", confirmed_at: "2026-08-01T00:00:00.000Z" };

/**
 * The predicates are `RETURNS TABLE` FUNCTIONS, so they are reached with `.rpc()`.
 * `results` maps predicate name to rows, or to an Error to simulate a failed read.
 */
function makeServiceClient(results: Record<string, unknown[] | Error>) {
  const asked: string[] = [];
  return {
    asked,
    client: {
      rpc: jest.fn(async (fn: string) => {
        asked.push(fn);
        const outcome = results[fn];
        return outcome instanceof Error
          ? { data: null, error: { message: outcome.message } }
          : { data: outcome ?? [], error: null };
      }),
    },
  };
}

function grantAdmin(results: Record<string, unknown[] | Error>) {
  const { client, asked } = makeServiceClient(results);
  mockRequireAdmin.mockResolvedValue({ adminEmail: "ops@dlogos.xyz", serviceClient: client });
  return { asked, client };
}

function call() {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
  return { req, res };
}

beforeEach(() => jest.clearAllMocks());

describe("GET /api/v2/admin/pledges/observability — the gate", () => {
  it("bails without answering when the admin gate refuses", async () => {
    // requireAdmin sends its own 401/403 and returns null. The route must not
    // then also write a body.
    mockRequireAdmin.mockResolvedValue(null);
    const { req, res } = call();

    await handler(req, res);

    expect(res._getData()).toBe("");
  });

  it("uses the @dlogos.xyz gate, not the unmaintained is_admin column", async () => {
    grantAdmin({});
    const { req, res } = call();

    await handler(req, res);

    // The neighbouring pledge admin routes authorize on `profiles.is_admin`,
    // which nothing in this codebase maintains, so they are fail-closed and
    // unreachable. This route deliberately does not inherit that.
    expect(mockRequireAdmin).toHaveBeenCalledWith(req, res, { allowedMethods: ["GET"] });
  });
});

describe("GET /api/v2/admin/pledges/observability — the three lists", () => {
  it("returns each predicate's rows under its own key", async () => {
    grantAdmin({
      pledge_stale_charge_reservations: [STALE, SETUP_STALE],
      pledge_unactioned_anomalies: [ANOMALY],
      pledge_missing_receipts: [MISSING],
    });
    const { req, res } = call();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const { data } = JSON.parse(res._getData());
    expect(data.staleReservations).toHaveLength(2);
    expect(data.anomalies).toEqual([ANOMALY]);
    expect(data.missingReceipts).toEqual([MISSING]);
    expect(data.unavailable).toEqual([]);
  });

  it("reads all three predicates by their contracted names", async () => {
    const { asked } = grantAdmin({});
    const { req, res } = call();

    await handler(req, res);

    expect(asked).toEqual(
      expect.arrayContaining([
        "pledge_stale_charge_reservations",
        "pledge_unactioned_anomalies",
        "pledge_missing_receipts",
      ])
    );
  });

  it("passes no cutoff arguments, so the SQL defaults stand", async () => {
    const { client } = grantAdmin({});
    const { req, res } = call();

    await handler(req, res);

    // 24h (the Stripe idempotency window) and 15min (so the list does not churn
    // on enqueues still in flight) are documented in the migration WITH their
    // reasoning. Restating either number here would put it in two places.
    expect(client.rpc).toHaveBeenCalledTimes(3);
    for (const callArgs of client.rpc.mock.calls) {
      expect(callArgs).toHaveLength(1);
      expect(typeof callArgs[0]).toBe("string");
    }
  });
});

describe("GET /api/v2/admin/pledges/observability — a broken list says so", () => {
  it("names a predicate that could not be read instead of returning it empty", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    grantAdmin({
      pledge_stale_charge_reservations: new Error("relation does not exist"),
      pledge_unactioned_anomalies: [ANOMALY],
      pledge_missing_receipts: [],
    });
    const { req, res } = call();

    await handler(req, res);

    const { data } = JSON.parse(res._getData());
    expect(data.unavailable).toEqual(["staleReservations"]);
    // Empty because it could not be read, and the payload says which.
    expect(data.staleReservations).toEqual([]);
    spy.mockRestore();
  });

  it("keeps the other lists when one predicate is missing", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    grantAdmin({
      pledge_stale_charge_reservations: new Error("relation does not exist"),
      pledge_unactioned_anomalies: [ANOMALY],
      pledge_missing_receipts: [MISSING],
    });
    const { req, res } = call();

    await handler(req, res);

    // A degraded page beats no page: an operator opens this precisely when
    // something is already wrong.
    const { data } = JSON.parse(res._getData());
    expect(data.anomalies).toEqual([ANOMALY]);
    expect(data.missingReceipts).toEqual([MISSING]);
    spy.mockRestore();
  });

  it("reports every failing predicate, not just the first", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    grantAdmin({
      pledge_stale_charge_reservations: new Error("nope"),
      pledge_unactioned_anomalies: new Error("nope"),
      pledge_missing_receipts: new Error("nope"),
    });
    const { req, res } = call();

    await handler(req, res);

    const { data } = JSON.parse(res._getData());
    expect(data.unavailable).toEqual(["staleReservations", "anomalies", "missingReceipts"]);
    spy.mockRestore();
  });

  it("distinguishes genuinely clear from unreadable", async () => {
    grantAdmin({
      pledge_stale_charge_reservations: [],
      pledge_unactioned_anomalies: [],
      pledge_missing_receipts: [],
    });
    const { req, res } = call();

    await handler(req, res);

    const { data } = JSON.parse(res._getData());
    expect(data.staleReservations).toEqual([]);
    // Same empty lists as the failure case above, and this is the field that
    // tells the two apart.
    expect(data.unavailable).toEqual([]);
  });
});
