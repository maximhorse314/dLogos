import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/milestone-override/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
import { requireAdmin } from "@/lib/api/adminGate";
const mockGate = requireAdmin as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * What is pinned: an unknown token is refused BEFORE it can post a sentence with
 * a hole in it; the save is a patch, so the mute toggle and the text editor
 * cannot reset each other; and `updated_by` comes from the gate.
 */
describe("/api/v2/admin/hub/milestone-override", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    op: "select" | "update" | "insert";
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
    values?: Record<string, unknown>;
  }

  function makeClient(existing: Record<string, unknown> | null = null) {
    const calls: Rec[] = [];
    const from = jest.fn((tableName: string) => {
      const rec: Rec = { table: tableName, op: "select", eq: [], is: [] };
      calls.push(rec);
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
        is: (c: string, v: unknown) => {
          rec.is.push([c, v]);
          return b;
        },
        maybeSingle: async () => ({ data: existing, error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(body: Record<string, unknown>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      body,
      url: "/api/v2/admin/hub/milestone-override",
    });
    return { res, done: handler(req, res) };
  }

  const base = { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID, ruleKey: "nomination.votes" };

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run({ ...base, muted: true });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("refuses a template naming a token this rule does not hydrate, and names it", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ ...base, override: "{{shows_count}} fans want {{guest_handle}}: {{link}}" });
    await done;

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toBe("Unknown token {{shows_count}} for this rule.");
    // Nothing reached the table: a rejected template must not half-save.
    expect(client.from).not.toHaveBeenCalled();
  });

  it("refuses an unknown rule key outright", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ ...base, ruleKey: "nomination.made_up", override: "{{link}}" });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("refuses a rule that belongs to another kind of page", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, ruleKey: "speaker.votes", muted: true });
    await done;

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toBe("That rule does not belong to this page.");
    expect(client.from).not.toHaveBeenCalled();
  });

  // The override ref is keyed by the RULE's entity type (ops-runner's
  // overrideRefFor), so this pair-typed rule is saved from the PODCAST page and
  // must not be caught by the check above.
  it("accepts podcast.new_nomination from a podcast page", async () => {
    const { client, calls } = makeClient(null);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, ruleKey: "podcast.new_nomination", muted: true });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.op === "insert")!;
    expect(write.values).toMatchObject({
      rule_key: "podcast.new_nomination",
      entity_type: "podcast",
      podcast_id: PODCAST_ID,
      profile_id: null,
    });
  });

  it("inserts a row keyed on the entity, attributed to the gate", async () => {
    const { client, calls } = makeClient(null);
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ ...base, override: "{{vote_count}} for {{guest_handle}}: {{link}}", muted: true });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.op === "insert")!;
    expect(write.table).toBe("milestone_entity_overrides");
    expect(write.values).toEqual({
      rule_key: "nomination.votes",
      entity_type: "nomination",
      podcast_id: PODCAST_ID,
      profile_id: PROFILE_ID,
      template_override: "{{vote_count}} for {{guest_handle}}: {{link}}",
      muted: true,
      updated_by: "ankit@dlogos.xyz",
    });
  });

  it("reads the existing row with .is on the NULL ref", async () => {
    const { client, calls } = makeClient(null);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { done } = run({ kind: "speaker", profileId: PROFILE_ID, ruleKey: "speaker.votes", muted: true });
    await done;

    const read = calls.find((c) => c.op === "select")!;
    expect(read.eq).toEqual([
      ["rule_key", "speaker.votes"],
      ["entity_type", "speaker"],
      ["profile_id", PROFILE_ID],
    ]);
    expect(read.is).toEqual([["podcast_id", null]]);
  });

  it("is a patch: muting alone keeps the stored text", async () => {
    const { client, calls } = makeClient({ id: "o1", template_override: "Custom {{link}}", muted: false });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ ...base, muted: true });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.op === "update")!;
    expect(write.values).toEqual({ template_override: "Custom {{link}}", muted: true, updated_by: "a@dlogos.xyz" });
    expect(write.eq).toEqual([["id", "o1"]]);
  });

  it("is a patch the other way: saving text alone keeps the mute", async () => {
    const { client, calls } = makeClient({ id: "o1", template_override: null, muted: true });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { done } = run({ ...base, override: "{{vote_count}} {{guest_handle}} {{podcast_name}} {{link}}" });
    await done;

    const write = calls.find((c) => c.op === "update")!;
    expect(write.values!.muted).toBe(true);
  });

  it("clears the override with null, and with a blank string", async () => {
    for (const override of [null, "   "]) {
      const { client, calls } = makeClient({ id: "o1", template_override: "Custom {{link}}", muted: false });
      mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
      const { done } = run({ ...base, override });
      await done;
      expect(calls.find((c) => c.op === "update")!.values!.template_override).toBeNull();
    }
  });
});
