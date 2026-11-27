import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/reopen";

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown, message?: string) => ({ success: true, data, message, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

jest.mock("@/admin-legacy/lib/pledging/http", () => ({ requirePledgeAdmin: jest.fn() }));
jest.mock("@/services/appConfig/pledgeGating", () => ({ getPledgeGating: jest.fn() }));
// The route hands the services the Drizzle db; they are mocked, so any value stands in for it.
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));

import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";

const PODCAST_ID = "00000000-0000-4000-8000-000000000301";
const NOMINEE_ID = "00000000-0000-4000-8000-000000000201";
const KEY = `${PODCAST_ID}::${NOMINEE_ID}`;
const SHOW_KEY = `${PODCAST_ID}::general`;

/**
 * A recording chain mock over the one table this route touches. Filters return `this` and
 * are logged, so a test can assert that the reopening is written with `.is("reopened_at",
 * null)` — the guard that makes a concurrent re-open a no-op rather than a fight with the
 * fact table's immutability trigger.
 */
function makeSupabase(script: {
  closures?: Array<{ id: string; nominee_profile_id: string | null; reason: string; closed_at: string }>;
  readError?: { code?: string; message?: string } | null;
  updateError?: { code?: string; message?: string } | null;
} = {}) {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const writes: Array<{ table: string; values: Record<string, unknown> }> = [];

  function builder(table: string) {
    let op = "select";

    const chain: Record<string, unknown> = {
      select: (...args: unknown[]) => (calls.push({ table, method: "select", args }), chain),
      update: (values: Record<string, unknown>) => {
        op = "update";
        writes.push({ table, values });
        return chain;
      },
      eq: (...args: unknown[]) => (calls.push({ table, method: "eq", args }), chain),
      is: (...args: unknown[]) => (calls.push({ table, method: "is", args }), chain),
      then(resolve: (v: unknown) => unknown) {
        if (op === "update") {
          return Promise.resolve({ data: null, error: script.updateError ?? null }).then(resolve);
        }
        return Promise.resolve({
          data: script.closures ?? [],
          error: script.readError ?? null,
        }).then(resolve);
      },
    };

    return chain;
  }

  return { client: { from: (table: string) => builder(table) }, calls, writes };
}

function activeClosure(nomineeProfileId: string | null) {
  return {
    id: "closure-1",
    nominee_profile_id: nomineeProfileId,
    reason: "wrong charity was filed",
    closed_at: "2026-08-16T10:00:00.000Z",
  };
}

describe("/api/v2/admin/pledges/nominations/[key]/reopen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getPledgeGating as jest.Mock).mockResolvedValue({
      savingEnabled: true,
      chargingEnabled: false,
      communicationsEnabled: true,
    });
  });

  function gateWith(client: unknown, adminProfileId: string | null = "admin-profile-1") {
    (requirePledgeAdmin as jest.Mock).mockResolvedValue({
      adminEmail: "someone@dlogos.xyz",
      serviceClient: client,
      adminProfileId,
    });
  }

  function makeReq(nominationKey: string, body: Record<string, unknown> = {}) {
    return createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
      body,
      query: { nominationKey },
    });
  }

  /**
   * The gate OWNS the response on refusal. A handler that answered anyway would either
   * double-send or overwrite a 403 with a 200 — and this route ends a compliance-adjacent
   * fact, so "did the gate actually run" is the first thing worth pinning.
   */
  it("does nothing at all when the admin gate refuses", async () => {
    (requirePledgeAdmin as jest.Mock).mockResolvedValue(null);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(res._getData()).toBe("");
  });

  it("refuses a query that is not a nomination key", async () => {
    const { client, writes } = makeSupabase();
    gateWith(client);
    const { req, res } = makeReq("not-a-key");

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).error).toBe("nomination_key_required");
    expect(writes).toHaveLength(0);
  });

  /**
   * THE CLOSURE FACT IS ENDED, NOT DELETED. `nomination_pledge_closures` refuses DELETE
   * outright and allows exactly one mutation, so the retraction is `reopened_at` plus its
   * attribution written onto the same row.
   */
  it("ends the closure fact and records who re-opened it and why", async () => {
    const { client, writes, calls } = makeSupabase({ closures: [activeClosure(NOMINEE_ID)] });
    gateWith(client);
    const { req, res } = makeReq(KEY, { reason: "recipient corrected" });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.closure).toBe("reopened");
    expect(body.data.closure_id).toBe("closure-1");

    const write = writes.find((w) => w.table === "nomination_pledge_closures")!;
    expect(write.values.reopened_at).toEqual(expect.any(String));
    expect(write.values.reopened_by).toBe("admin-profile-1");
    expect(write.values.reopen_reason).toBe("recipient corrected");

    // Scoped to the row that was read, and guarded on it still being active.
    expect(calls).toEqual(
      expect.arrayContaining([
        { table: "nomination_pledge_closures", method: "eq", args: ["id", "closure-1"] },
        { table: "nomination_pledge_closures", method: "is", args: ["reopened_at", null] },
      ])
    );
  });

  // The reopening is the only legal mutation; nothing else on the row may move.
  it("writes only the reopening columns", async () => {
    const { client, writes } = makeSupabase({ closures: [activeClosure(NOMINEE_ID)] });
    gateWith(client);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    const write = writes[0]!;
    expect(Object.keys(write.values).sort()).toEqual(
      ["reopen_reason", "reopened_at", "reopened_by", "updated_at"].sort()
    );
    expect(write.values.reopen_reason).toBeNull();
  });

  it("re-opens a show-level closure through the general key", async () => {
    const { client, writes } = makeSupabase({ closures: [activeClosure(null)] });
    gateWith(client);
    const { req, res } = makeReq(SHOW_KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.closure).toBe("reopened");
    expect(writes).toHaveLength(1);
  });

  /**
   * A show-wide closure INHERITS down to every nomination (20260812100408 §5), so
   * re-opening one nomination under it would change nothing while reporting success.
   */
  it("refuses when only a show-wide closure covers the nomination, and says which key to use", async () => {
    const { client, writes } = makeSupabase({ closures: [activeClosure(null)] });
    gateWith(client);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(409);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("pledging_closed_show_wide");
    expect(body.message).toMatch(/whole show/i);
    expect(writes).toHaveLength(0);
  });

  // Idempotent, and 200: re-opening an open nomination is the state the operator wanted.
  it("answers already_open when nothing is closed, and writes nothing", async () => {
    const { client, writes } = makeSupabase({ closures: [] });
    gateWith(client);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.closure).toBe("already_open");
    expect(writes).toHaveLength(0);
  });

  // Another admin got there first: PLD04 is the fact table refusing to re-write a reopening.
  it("treats a PLD04 on the update as an already-open race", async () => {
    const { client } = makeSupabase({
      closures: [activeClosure(NOMINEE_ID)],
      updateError: { code: "PLD04", message: "a reopened closure cannot be un-reopened" },
    });
    gateWith(client);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.closure).toBe("already_open");
    expect(JSON.stringify(body)).not.toContain("PLD04");
  });

  it("reports a failed read as a 500 rather than a successful re-open", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client, writes } = makeSupabase({ readError: { message: "connection reset" } });
    gateWith(client);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData()).error).toBe("reopen_pledging_failed");
    expect(writes).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledWith("Failed to re-open pledging for a nomination:", {
      nominationKey: KEY,
      error: { message: "connection reset" },
    });
    errorSpy.mockRestore();
  });

  /**
   * NOT GATED on the kill switches — re-opening moves no money — but an operator who reads
   * "re-opened" while saving is off would wait for pledges that cannot arrive.
   */
  it("re-opens while pledge saving is off, and says so", async () => {
    (getPledgeGating as jest.Mock).mockResolvedValue({
      savingEnabled: false,
      chargingEnabled: false,
      communicationsEnabled: false,
    });
    const { client, writes } = makeSupabase({ closures: [activeClosure(NOMINEE_ID)] });
    gateWith(client);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(writes).toHaveLength(1);
    expect(body.data.pledge_saving_enabled).toBe(false);
    expect(body.message).toMatch(/pledge saving is switched off/i);
  });

  it("refuses a reason longer than the column's contract", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const { client, writes } = makeSupabase({ closures: [activeClosure(NOMINEE_ID)] });
    gateWith(client);
    const { req, res } = makeReq(KEY, { reason: "x".repeat(501) });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).error).toBe("invalid_reopen_request");
    expect(writes).toHaveLength(0);
    expect(warnSpy).toHaveBeenCalledWith("Rejected a pledging re-open:", {
      nominationKey: KEY,
      issues: [expect.stringContaining("reason")],
    });
    warnSpy.mockRestore();
  });

  // Attribution is best-effort, exactly as it is on close: the gate has already established
  // WHO this is by email, and `reopened_by` is nullable.
  it("still re-opens when the admin profile id could not be derived", async () => {
    const { client, writes } = makeSupabase({ closures: [activeClosure(NOMINEE_ID)] });
    gateWith(client, null);
    const { req, res } = makeReq(KEY);

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(writes[0]!.values.reopened_by).toBeNull();
  });
});
