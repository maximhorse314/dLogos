import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/overview/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
import { requireHubAccess } from "@/lib/api/adminGate";
const mockGate = requireHubAccess as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The honesty rule this route exists to keep: a count the rpc did not supply stays
 * `null`. A `0` here is a claim ("nobody has voted"), and the hub renders it as one.
 */
describe("GET /api/v2/admin/hub/overview", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  function makeClient(
    result: { data?: unknown; error?: { message: string } | null },
    // The speaker-only page_config.view_override read alongside the rpc.
    // Defaults to "no row" so the many podcast/nomination-kind tests (which
    // never take this path — loadProfileView returns early for those kinds)
    // don't need to know it exists.
    profileConfig: { data?: unknown; error?: { message: string } | null } = { data: null, error: null },
    // `app_configs` rows (the pledge gating switches), read with `.in("key", ...)`.
    appConfigs: Array<{ key: string; value: unknown }> = [],
  ) {
    const rpc = jest.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
    const maybeSingle = jest.fn(async () => ({ data: profileConfig.data ?? null, error: profileConfig.error ?? null }));
    const from = jest.fn(() => ({
      select: () => ({ eq: () => ({ maybeSingle }), in: async () => ({ data: appConfigs, error: null }) }),
    }));
    return { client: { rpc, from }, rpc, maybeSingle };
  }

  function run(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query,
      url: "/api/v2/admin/hub/overview",
    });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("400s a ref that does not match the kind", async () => {
    const { client } = makeClient({ data: {} });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    // A nomination needs BOTH refs; one alone is a caller addressing the wrong thing.
    const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID });
    await done;
    expect(res._getStatusCode()).toBe(400);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "bad_request" });
    expect(typeof body.message).toBe("string");
  });

  it("calls the rpc with the kind's own refs and shapes the nomination stats", async () => {
    const { client, rpc } = makeClient({ data: { votes: 333, votes_7d: 4, comments: 41, shares: 57 } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;

    expect(rpc).toHaveBeenCalledWith("hub_overview_counts", {
      p_kind: "nomination",
      p_podcast_id: PODCAST_ID,
      p_profile_id: PROFILE_ID,
    });
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.stats.map((s: { id: string }) => s.id)).toEqual([
      "votes",
      "votes7d",
      "comments",
      "shares",
      "next",
      "lastPost",
    ]);
    expect(body.data.stats[0]).toEqual({ id: "votes", label: "Votes", value: 333 });
    expect(body.data.nextMilestone).toBeNull();
    expect(body.data.lastPost).toBeNull();
  });

  it("keeps a missing count NULL — never 0", async () => {
    const { client } = makeClient({ data: { votes: 12, votes_7d: null, comments: 0, shares: null } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;

    const stats = JSON.parse(res._getData()).data.stats as Array<{ id: string; value: unknown }>;
    expect(stats.find((s) => s.id === "votes7d")?.value).toBeNull();
    expect(stats.find((s) => s.id === "shares")?.value).toBeNull();
    // A real zero is still a real zero.
    expect(stats.find((s) => s.id === "comments")?.value).toBe(0);
  });

  it("composes `top` from the name + a grouped vote count, and nulls it when either is missing", async () => {
    const { client } = makeClient({
      data: { votes: 3120, votes_7d: 61, nominations: 218, top_guest_name: "Richard Heart", top_guest_votes: 1186 },
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const stats = JSON.parse(res._getData()).data.stats as Array<{ id: string; label: string; value: unknown }>;
    expect(stats.map((s) => s.id)).toEqual(["votes", "votes7d", "nominations", "top", "next", "lastPost"]);
    expect(stats.find((s) => s.id === "top")).toEqual({
      id: "top",
      label: "Top guest",
      value: "Richard Heart, 1,186 votes",
    });

    const empty = makeClient({ data: { votes: 0, votes_7d: 0, nominations: 0, top_guest_name: null, top_guest_votes: null } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: empty.client });
    const second = run({ kind: "podcast", podcast: PODCAST_ID });
    await second.done;
    const secondStats = JSON.parse(second.res._getData()).data.stats as Array<{ id: string; value: unknown }>;
    expect(secondStats.find((s) => s.id === "top")?.value).toBeNull();
  });

  it("reads a speaker's top SHOW, not its top guest", async () => {
    const { client } = makeClient({
      data: { votes: 403, votes_7d: 9, shows: 7, top_show_name: "The Joe Rogan Experience", top_show_votes: 333 },
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;
    const stats = JSON.parse(res._getData()).data.stats as Array<{ id: string; label: string; value: unknown }>;
    expect(stats.map((s) => s.id)).toEqual(["votes", "votes7d", "shows", "top", "next", "lastPost"]);
    expect(stats.find((s) => s.id === "top")).toEqual({
      id: "top",
      label: "Top show",
      value: "The Joe Rogan Experience, 333 votes",
    });
  });

  it("omits profileView for a podcast/nomination entity — no fan/speaker duality to override", async () => {
    const { client } = makeClient({ data: { votes: 1 } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    // A podcast reads its own page_config for the pledging switch, but never a profile view.
    const podcast = run({ kind: "podcast", podcast: PODCAST_ID });
    await podcast.done;
    expect(JSON.parse(podcast.res._getData()).data).not.toHaveProperty("profileView");

    // A nomination reads its pledging switches (20261014130000), never a profile view.
    const nomination = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await nomination.done;
    expect(client.from).not.toHaveBeenCalledWith("profiles");
    expect(JSON.parse(nomination.res._getData()).data).not.toHaveProperty("profileView");
    spy.mockRestore();
  });

  it("reports a speaker's real page_config.view_override, not a fabricated default", async () => {
    const { client } = makeClient({ data: { votes: 1 } }, { data: { page_config: { view_override: "fan" } }, error: null });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;
    expect(JSON.parse(res._getData()).data.profileView).toBe("fan");
  });

  it("reports null (auto) for a speaker with no override, not undefined", async () => {
    const { client } = makeClient({ data: { votes: 1 } }); // profileConfig defaults to no row
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;
    const body = JSON.parse(res._getData());
    expect(body.data).toHaveProperty("profileView");
    expect(body.data.profileView).toBeNull();
  });

  it("reports a podcast's pledging switch from its page_config", async () => {
    const { client } = makeClient({ data: { votes: 1 } }, { data: { page_config: { pledge_enabled: true } } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(JSON.parse(res._getData()).data.pledgeEnabled).toBe(true);
  });

  it("reports pledging off for a podcast whose page_config never set it, while the default is off", async () => {
    const { client } = makeClient({ data: { votes: 1 } }, { data: { page_config: { hidden: false } } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const data = JSON.parse(res._getData()).data;
    expect(data.pledgeEnabled).toBe(false);
    expect(data.pledgeEnabledIsDefault).toBe(true);
  });

  // pledge_enabled_by_default (2026-10-12): a show that never set its switch is on, and
  // the hub says it is the default rather than reporting a switch nobody turned on.
  it("reports a podcast with no switch as on by default once the global default is on", async () => {
    const { client } = makeClient(
      { data: { votes: 1 } },
      { data: { page_config: {} } },
      [{ key: "pledge_enabled_by_default", value: "true" }],
    );
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const data = JSON.parse(res._getData()).data;
    expect(data.pledgeEnabled).toBe(true);
    expect(data.pledgeEnabledIsDefault).toBe(true);
  });

  it("keeps a podcast switched off, off and not 'default', under a default of on", async () => {
    const { client } = makeClient(
      { data: { votes: 1 } },
      { data: { page_config: { pledge_enabled: false } } },
      [{ key: "pledge_enabled_by_default", value: "true" }],
    );
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const data = JSON.parse(res._getData()).data;
    expect(data.pledgeEnabled).toBe(false);
    expect(data.pledgeEnabledIsDefault).toBe(false);
  });

  it("reports the pledging switch as unknown (null) when its read fails, never as off", async () => {
    const { client } = makeClient({ data: { votes: 1 } }, { error: { message: "timeout" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const body = JSON.parse(res._getData());
    expect(body.data).toHaveProperty("pledgeEnabled");
    expect(body.data.pledgeEnabled).toBeNull();
    spy.mockRestore();
  });

  it("carries no pledging switch for a speaker", async () => {
    const { client } = makeClient({ data: { votes: 1 } }, { data: { page_config: { pledge_enabled: true } } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;
    const data = JSON.parse(res._getData()).data;
    expect(data).not.toHaveProperty("pledgeEnabled");
    expect(data).not.toHaveProperty("nominationPledging");
  });

  describe("a nomination's pledging", () => {
    /** Per-table answers, with a builder that takes any number of .eq filters. */
    function nominationClient(tables: Record<string, { data?: unknown; error?: { message: string } | null }>) {
      const rpc = jest.fn(async () => ({ data: { votes: 1 }, error: null }));
      const from = jest.fn((table: string) => {
        const builder = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: async () => ({ data: tables[table]?.data ?? null, error: tables[table]?.error ?? null }),
        };
        return builder;
      });
      return { rpc, from };
    }

    it("returns the show's switch, the nomination's override and the answer", async () => {
      const client = nominationClient({
        podcasts: { data: { page_config: { pledge_enabled: true } } },
        podcast_nomination_metadata: { data: { pledge_enabled: false } },
      });
      mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
      const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
      await done;
      const data = JSON.parse(res._getData()).data;
      expect(data.nominationPledging).toEqual({ show: true, showIsDefault: false, override: false, effective: false });
      expect(data).not.toHaveProperty("pledgeEnabled");
    });

    it("reads a nomination with no metadata row as following the show", async () => {
      const client = nominationClient({ podcasts: { data: { page_config: { pledge_enabled: true } } } });
      mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
      const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
      await done;
      expect(JSON.parse(res._getData()).data.nominationPledging).toEqual({ show: true, showIsDefault: false, override: null, effective: true });
    });

    it("is unknown (null) when a read fails, never off", async () => {
      const client = nominationClient({
        podcasts: { data: { page_config: { pledge_enabled: true } } },
        podcast_nomination_metadata: { error: { message: "timeout" } },
      });
      mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
      const spy = jest.spyOn(console, "error").mockImplementation(() => {});
      const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
      await done;
      const data = JSON.parse(res._getData()).data;
      expect(data).toHaveProperty("nominationPledging");
      expect(data.nominationPledging).toBeNull();
      spy.mockRestore();
    });
  });

  it("500s with a user-facing message when the rpc errors, and leaks no driver text", async () => {
    const { client } = makeClient({ error: { message: "relation \"nomination_signatures\" does not exist" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "read_failed" });
    expect(res._getData()).not.toContain("does not exist");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
