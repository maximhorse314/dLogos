import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/milestones/rules";

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
const mockGate = requireAdmin as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * THE PROPERTY THIS FILE EXISTS FOR: a ladder that gains a rung the entities
 * are already past must record those rungs as HISTORY. The nightly reconcile
 * calls `milestone_backfill_ladders('pending')`, so without an explicit
 * baseline call at save time, adding "200" to the vote ladder queues a post for
 * every nomination already over 200 — at 04:20, all at once.
 */
describe("/api/v2/admin/milestones/rules", () => {
  interface Rec {
    table: string;
    op: "select" | "update";
    values?: Record<string, unknown>;
    eq: Array<[string, unknown]>;
  }

  function makeClient(rows: Array<Record<string, unknown>>) {
    const calls: Rec[] = [];
    const order: string[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "select", eq: [] };
      calls.push(rec);
      const b: Record<string, unknown> = {
        select: () => b,
        update: (values: Record<string, unknown>) => {
          rec.op = "update";
          rec.values = values;
          order.push("update");
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        maybeSingle: async () => ({ data: rows.find((r) => r.rule_key === rec.eq[0]?.[1]) ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return b;
    });
    const rpc = jest.fn(async () => {
      order.push("rpc");
      return { data: 3, error: null };
    });
    return { client: { from, rpc }, calls, rpc, order };
  }

  const VOTES = { rule_key: "nomination.votes", enabled: true, ladder: [5, 10], cadence: null };
  const NEW_NOM = { rule_key: "podcast.new_nomination", enabled: true, ladder: [5], cadence: null };
  const LEADERBOARD = { rule_key: "podcast.leaderboard", enabled: true, ladder: null, cadence: "week" };

  function run(method: "GET" | "PUT", body?: Record<string, unknown>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, body, url: "/api/v2/admin/milestones/rules" });
    return { res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run("PUT", { ruleKey: "nomination.votes", ladder: [5] });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("records the new rungs as history, AFTER the write", async () => {
    const { client, calls, rpc, order } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { ruleKey: "nomination.votes", ladder: [5, 10, 200] });
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(calls.find((c) => c.op === "update")!.values).toEqual({ ladder: [5, 10, 200] });
    expect(rpc).toHaveBeenCalledWith("milestone_backfill_ladders", {
      p_status: "baseline",
      p_rule_keys: ["nomination.votes"],
    });
    // Backfilling before the write would read the OLD ladder and record nothing.
    expect(order).toEqual(["update", "rpc"]);
  });

  it("does not backfill when the ladder did not move", async () => {
    const { client, rpc } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    // Same rungs, typed out of order and repeated: normalising makes this a no-op.
    const { res, done } = run("PUT", { ruleKey: "nomination.votes", ladder: [10, 5, 5] });
    await done;
    expect(res._getStatusCode()).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("baselines when a ladder rule is switched back on", async () => {
    const { client, rpc } = makeClient([{ ...VOTES, enabled: false }]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", { ruleKey: "nomination.votes", enabled: true });
    await done;
    expect(res._getStatusCode()).toBe(200);
    // The backfill only touches ENABLED rules, so everything this rule slept
    // through is picked up by the nightly reconcile as `pending` — i.e. posted.
    expect(rpc).toHaveBeenCalledWith("milestone_backfill_ladders", {
      p_status: "baseline",
      p_rule_keys: ["nomination.votes"],
    });
  });

  it("does not backfill when a rule is switched OFF", async () => {
    const { client, rpc } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { done } = run("PUT", { ruleKey: "nomination.votes", enabled: false });
    await done;
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a second rung on podcast.new_nomination, and says why", async () => {
    const { client, calls, rpc } = makeClient([NEW_NOM]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { ruleKey: "podcast.new_nomination", ladder: [5, 10] });
    await done;

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toMatch(/one rung/i);
    expect(calls.filter((c) => c.op === "update")).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a ladder on a rule that has none", async () => {
    const { client, calls } = makeClient([LEADERBOARD]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", { ruleKey: "podcast.leaderboard", ladder: [1, 2] });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(calls.filter((c) => c.op === "update")).toEqual([]);
  });

  it("refuses an empty ladder rather than silently retiring the rule", async () => {
    const { client } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", { ruleKey: "nomination.votes", ladder: [] });
    await done;
    expect(res._getStatusCode()).toBe(400);
  });

  it("merges the registry's half with the DB's half on read", async () => {
    const { client } = makeClient([VOTES, NEW_NOM, LEADERBOARD]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("GET");
    await done;

    const rules = JSON.parse(res._getData()).data.rules as Array<Record<string, unknown>>;
    const votes = rules.find((r) => r.ruleKey === "nomination.votes")!;
    expect(votes.ladder).toEqual([5, 10]);
    expect(votes.trigger).toBe("ladder");
    expect(votes.singleRung).toBe(false);
    expect(rules.find((r) => r.ruleKey === "podcast.new_nomination")!.singleRung).toBe(true);

    // Momentum rules re-fire weekly, and the registry description is what says
    // so. Rendered unlabelled, a run of them reads as duplicates.
    const momentum = rules.find((r) => r.ruleKey === "podcast.momentum")!;
    expect(String(momentum.description)).toMatch(/each week the level holds/);

    // Every registry rule appears, even one with no DB row yet: a rule missing
    // from the tab is a rule nobody can turn off.
    expect(rules).toHaveLength(13);
  });
});
