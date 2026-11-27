import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/milestones/templates";

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
const mockGate = requireAdmin as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * THE PROPERTY THIS FILE EXISTS FOR: `resolveMilestoneTemplate` replaces an
 * unknown `{{token}}` with the empty string rather than throwing, so a typo
 * does not fail — it posts a sentence with a hole in it, at 04:20, to the
 * public account, and nothing downstream can tell that from a deliberate blank.
 * The save is the last moment a person is present to be told.
 */
describe("/api/v2/admin/milestones/templates", () => {
  interface Rec {
    table: string;
    op: "select" | "update" | "insert";
    values?: Record<string, unknown>;
    eq: Array<[string, unknown]>;
  }

  function makeClient(rows: Array<Record<string, unknown>>) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "select", eq: [] };
      calls.push(rec);
      // The filters are APPLIED, not merely recorded: a read that forgets
      // `is_default` has to come back with the alternate in it, or the test is
      // an assertion about a call rather than about what the editor is handed.
      const matching = () => rows.filter((r) => rec.eq.every(([c, v]) => r[c] === v));
      const b: Record<string, unknown> = {
        select: () => b,
        update: (values: Record<string, unknown>) => {
          rec.op = "update";
          rec.values = values;
          return b;
        },
        insert: (values: Record<string, unknown>) => {
          rec.op = "insert";
          rec.values = values;
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        maybeSingle: async () => ({ data: matching()[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: matching(), error: null }).then(resolve),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  const VOTES = {
    id: "tpl-1",
    rule_key: "nomination.votes",
    is_default: true,
    template: "{{vote_count}} fans want {{guest_handle}} on {{podcast_name}}. Add your vote: {{link}}",
  };
  /**
   * What Task 2 copied out of the legacy table: an ALTERNATE under the same
   * rule. Every real DB has these, and a fixture without one cannot tell a
   * default-only read from an unfiltered one.
   */
  const VOTES_LEGACY_ALTERNATE = {
    id: "tpl-legacy-1",
    rule_key: "nomination.votes",
    is_default: false,
    template: "LEGACY ALTERNATE {{vote_count}} {{link}}",
  };

  function run(method: "GET" | "PUT", body?: Record<string, unknown>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, body, url: "/api/v2/admin/milestones/templates" });
    return { res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run("PUT", { ruleKey: "nomination.votes", template: "x {{link}}" });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("refuses an unknown token BEFORE it can post a sentence with a hole in it", async () => {
    const { client, calls } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { ruleKey: "nomination.votes", template: "{{vote_kount}} fans: {{link}}" });
    await done;

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toContain("vote_kount");
    expect(calls.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("refuses a token that belongs to another rule", async () => {
    const { client } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    // top3 is real, and the leaderboard rule's alone. Spent here it renders blank.
    const { res, done } = run("PUT", { ruleKey: "nomination.votes", template: "{{top3}} {{link}}" });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toContain("top3");
  });

  it("updates the rule's existing default in place", async () => {
    const { client, calls } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { ruleKey: "nomination.votes", template: "  {{vote_count}} fans. {{link}}  " });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.op === "update")!;
    expect(write.table).toBe("milestone_templates");
    // Trimmed: the stored text is what posts, and leading blanks would ship.
    expect(write.values).toEqual({ template: "{{vote_count}} fans. {{link}}" });
    expect(write.eq).toEqual([["id", "tpl-1"]]);
  });

  it("creates the default when the rule has none, rather than saving nothing", async () => {
    const { client, calls } = makeClient([]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { ruleKey: "speaker.votes", template: "{{vote_count}} votes. {{link}}" });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.op === "insert")!;
    expect(write.values).toMatchObject({ rule_key: "speaker.votes", is_default: true, enabled: true });
  });

  it("shows the DEFAULT, not a migrated legacy alternate under the same rule", async () => {
    const { client, calls } = makeClient([VOTES_LEGACY_ALTERNATE, VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("GET");
    await done;

    const templates = JSON.parse(res._getData()).data.templates as Array<Record<string, unknown>>;
    const votes = templates.find((t) => t.ruleKey === "nomination.votes")!;
    // The alternate is listed FIRST, so an unfiltered read picks it up — and
    // saving would then write it over the text the poster actually uses.
    expect(votes.template).toBe(VOTES.template);
    expect(calls[0].eq).toContainEqual(["is_default", true]);
  });

  it("saves over the default row only, never an alternate", async () => {
    const { client, calls } = makeClient([VOTES_LEGACY_ALTERNATE, VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("PUT", { ruleKey: "nomination.votes", template: "{{vote_count}} fans. {{link}}" });
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(calls.find((c) => c.op === "update")!.eq).toEqual([["id", "tpl-1"]]);
  });

  it("returns every rule's default and the registry text it came from", async () => {
    const { client } = makeClient([VOTES]);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run("GET");
    await done;

    const templates = JSON.parse(res._getData()).data.templates as Array<Record<string, unknown>>;
    expect(templates).toHaveLength(13);
    const votes = templates.find((t) => t.ruleKey === "nomination.votes")!;
    expect(votes.template).toBe(VOTES.template);
    expect(votes.registryDefault).toBe(VOTES.template);
    // A rule with no row yet falls back to the registry, so the editor opens on
    // the text that would actually post rather than on a blank box.
    const speaker = templates.find((t) => t.ruleKey === "speaker.votes")!;
    expect(String(speaker.template).length).toBeGreaterThan(0);
    expect(speaker.template).toBe(speaker.registryDefault);
  });
});
