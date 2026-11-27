import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/milestones/config";

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
const mockGate = requireAdmin as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * THE PROPERTY THIS FILE EXISTS FOR: turning X posting on goes through
 * `flip_x_posting`, never through a plain `.update()`. Two PostgREST calls are
 * two transactions, and between them the dispatcher can wake, see a live switch
 * and a full backlog, and post a day of accumulated milestones at once.
 */
describe("/api/v2/admin/milestones/config", () => {
  interface Rec {
    table: string;
    op: "select" | "update";
    values?: Record<string, unknown>;
  }

  /**
   * `row` may be a SEQUENCE, consumed one per point read, because
   * `flip_x_posting` seeds the singleton — so the row the route sees after the
   * flip is not the row it saw before it.
   */
  function makeClient(row: Record<string, unknown> | null | Array<Record<string, unknown> | null>, rpcResult: unknown = { enabled: true, was: false, baselined: 0 }) {
    const calls: Rec[] = [];
    const reads = Array.isArray(row) ? [...row] : null;
    const nextRow = () => (reads ? (reads.length > 1 ? reads.shift()! : reads[0]) : (row as Record<string, unknown> | null));
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "select" };
      calls.push(rec);
      const b: Record<string, unknown> = {
        select: () => b,
        update: (values: Record<string, unknown>) => {
          rec.op = "update";
          rec.values = values;
          return b;
        },
        eq: () => b,
        order: () => b,
        limit: () => b,
        maybeSingle: async () => ({ data: nextRow(), error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return b;
    });
    const rpc = jest.fn(
      async (): Promise<{ data: unknown; error: { message: string } | null }> => ({ data: rpcResult, error: null }),
    );
    return { client: { from, rpc }, calls, rpc };
  }

  const ROW = { id: "cfg-1", test_mode: true, x_posting_enabled: false };

  function run(method: "GET" | "PUT", body?: Record<string, unknown>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method,
      body,
      url: "/api/v2/admin/milestones/config",
    });
    return { res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run("PUT", { xPostingEnabled: true });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("turns X posting ON through flip_x_posting, never a plain update", async () => {
    const { client, calls, rpc } = makeClient(ROW, { enabled: true, was: false, baselined: 12 });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { xPostingEnabled: true });
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(rpc).toHaveBeenCalledWith("flip_x_posting", { p_enabled: true });
    // The switch is never written by hand: that is the whole point.
    expect(calls.filter((c) => c.op === "update").map((c) => c.values)).toEqual([]);
    const payload = JSON.parse(res._getData());
    expect(payload.data.config.xPostingEnabled).toBe(true);
    // The admin is TOLD what the flip wrote off. A silent 12 is a dozen
    // milestones an admin will look for on X and never find.
    expect(payload.data.baselined).toBe(12);
    expect(payload.message).toContain("12");
  });

  /**
   * ARMING POSTING WITH TEST MODE STILL ON LOOKS LIKE GOING LIVE AND IS NOT. The
   * poster records a `test_mode` row and sends nothing, so an admin who flips the
   * switch, reads "Posting is on." and waits for a tweet waits forever — and the
   * evidence they would check (the post log) fills up with rows that look posted.
   */
  it("says so when posting is armed while test mode is still on", async () => {
    const { client } = makeClient(ROW, { enabled: true, was: false, baselined: 0 });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { xPostingEnabled: true });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const payload = JSON.parse(res._getData());
    expect(payload.data.config).toEqual({ testMode: true, xPostingEnabled: true });
    expect(payload.message).toBe("Posting is on. Test mode is on, so nothing goes to X yet.");
  });

  it("keeps the backlog count when it warns about test mode: both facts, one message", async () => {
    const { client } = makeClient(ROW, { enabled: true, was: false, baselined: 3 });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { xPostingEnabled: true });
    await done;

    const { message } = JSON.parse(res._getData());
    expect(message).toContain("3 queued milestones were recorded as history and will not post.");
    expect(message).toContain("Test mode is on, so nothing goes to X yet.");
  });

  it("drops the test-mode warning when the same save turns test mode off", async () => {
    const { client } = makeClient(ROW, { enabled: true, was: false, baselined: 0 });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { xPostingEnabled: true, testMode: false });
    await done;

    expect(JSON.parse(res._getData()).message).toBe("Posting is on.");
  });

  it("says nothing about test mode when the save did not touch the posting switch", async () => {
    const { client } = makeClient(ROW);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { testMode: true });
    await done;

    expect(JSON.parse(res._getData()).message).toBe("Saved.");
  });

  it("turns it OFF through the same function", async () => {
    const { client, rpc } = makeClient({ ...ROW, x_posting_enabled: true }, { enabled: false, was: true, baselined: 0 });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", { xPostingEnabled: false });
    await done;
    expect(res._getStatusCode()).toBe(200);
    expect(rpc).toHaveBeenCalledWith("flip_x_posting", { p_enabled: false });
  });

  it("writes test mode on its own, and never touches the inert `enabled` column", async () => {
    const { client, calls, rpc } = makeClient(ROW);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { testMode: false });
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    const update = calls.find((c) => c.op === "update")!;
    expect(update.table).toBe("milestone_tweet_config");
    expect(update.values).toEqual({ test_mode: false });
  });

  /**
   * `milestone_tweet_config.enabled` is read by nothing: the detectors, the
   * dispatcher and the poster all gate on x_posting_enabled + test_mode, and its
   * one historical reader lost its trigger in Task 2. A route that still accepted
   * it would let a caller move a setting that governs nothing.
   */
  it("ignores the inert `enabled` column entirely", async () => {
    const { client, calls, rpc } = makeClient(ROW);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { enabled: true });
    await done;

    // Nothing else in the body, so nothing to do: the same answer as an empty one.
    expect(res._getStatusCode()).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.op === "update")).toEqual([]);
  });

  /**
   * THE FLIP IS THE CONSEQUENTIAL WRITE, so it goes first: writing test mode and
   * then failing the flip would leave the rehearsal switch already moved with
   * posting still off, a half-applied save nobody was told about.
   */
  it("flips before it writes test mode", async () => {
    const { client, rpc } = makeClient(ROW);
    const order: string[] = [];
    rpc.mockImplementation(async () => {
      order.push("rpc");
      return { data: { enabled: true, was: false, baselined: 0 }, error: null };
    });
    const originalFrom = client.from;
    (client as { from: unknown }).from = jest.fn((table: string) => {
      const builder = originalFrom(table) as Record<string, unknown>;
      const update = builder.update as (v: Record<string, unknown>) => unknown;
      builder.update = (v: Record<string, unknown>) => {
        order.push("update");
        return update(v);
      };
      return builder;
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { testMode: false, xPostingEnabled: true });
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(order).toEqual(["rpc", "update"]);
  });

  it("leaves test mode unmoved when the flip fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client, calls, rpc } = makeClient(ROW);
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { testMode: false, xPostingEnabled: true });
    await done;

    expect(res._getStatusCode()).toBe(500);
    expect(calls.filter((c) => c.op === "update")).toEqual([]);
    expect(JSON.parse(res._getData()).message).toMatch(/nothing else was changed/);
    expect(errorSpy).toHaveBeenCalledWith("[admin/milestones/config] flip failed:", { message: "boom" });
    errorSpy.mockRestore();
  });

  it("refuses a body with no switch in it", async () => {
    const { client, calls, rpc } = makeClient(ROW);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", {});
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.op === "update")).toEqual([]);
  });

  /**
   * The both-fields save against a database that has never been seeded. The flip
   * CREATES the row, so answering "the settings row is missing" afterwards would
   * report a save that half-landed as one that did not happen at all.
   */
  it("re-reads the row the flip seeded, instead of refusing the test-mode half", async () => {
    const { client, calls, rpc } = makeClient([null, { id: "cfg-new", test_mode: true, x_posting_enabled: true }]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", { xPostingEnabled: true, testMode: false });
    await done;

    expect(rpc).toHaveBeenCalledWith("flip_x_posting", { p_enabled: true });
    expect(res._getStatusCode()).toBe(200);
    const update = calls.find((c) => c.op === "update");
    expect(update?.values).toEqual({ test_mode: false });
    expect(JSON.parse(res._getData()).data.config).toEqual({ testMode: false, xPostingEnabled: true });
  });

  it("still refuses test mode alone when nothing has seeded a row", async () => {
    const { client, calls, rpc } = makeClient(null);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", { testMode: false });
    await done;

    expect(rpc).not.toHaveBeenCalled();
    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData()).error).toBe("no_config_row");
    expect(calls.filter((c) => c.op === "update")).toEqual([]);
  });

  it("reads an absent config row as dark and in test mode", async () => {
    const { client } = makeClient(null);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("GET");
    await done;
    const { config } = JSON.parse(res._getData()).data;
    expect(config).toEqual({ testMode: true, xPostingEnabled: false });
  });
});
