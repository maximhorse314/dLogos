import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/share-overrides/handler";

jest.mock("@/lib/api/adminGate", () => ({
  requireHubAccess: jest.fn(),
}));



// The redraw of the page's stored images is fire and forget on the server; stubbed here.
jest.mock("@/services/shareImages", () => ({ redrawStoredShareImages: jest.fn() }));

import { requireHubAccess } from "@/lib/api/adminGate";
import { redrawStoredShareImages } from "@/services/shareImages";

const mockGate = requireHubAccess as jest.Mock;
const mockRedraw = redrawStoredShareImages as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The admin write half of the persisted-override pair. What it must get right is
 * that `page_config` is ONE column with several writers: the override save reads
 * the current blob and re-writes it with only `share_overrides` touched, so a
 * layout save and an image save cannot clobber each other.
 */
describe("PATCH /api/v2/admin/hub/share-overrides", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  type Rec = {
    table: string;
    select: string;
    eq: Array<[string, unknown]>;
    update?: Record<string, unknown>;
    upsert?: { values: Record<string, unknown>; opts?: Record<string, unknown> };
  };

  function makeClient(opts: { current?: Record<string, unknown> | null; writeError?: { message: string } } = {}) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, select: "", eq: [] };
      calls.push(rec);
      const b: Record<string, unknown> = {
        select: (cols: string) => {
          rec.select = cols;
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        update: (values: Record<string, unknown>) => {
          rec.update = values;
          return b;
        },
        upsert: (values: Record<string, unknown>, o?: Record<string, unknown>) => {
          rec.upsert = { values, opts: o };
          return b;
        },
        maybeSingle: async () => ({
          data: opts.current === undefined ? { page_config: null } : { page_config: opts.current },
          error: null,
        }),
        then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) =>
          Promise.resolve({ data: null, error: opts.writeError ?? null }).then(ok, err),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(body: Record<string, unknown>, method: "PATCH" | "POST" = "PATCH") {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, body, url: "/api/v2/admin/hub/share-overrides" });
    return { req, res, done: handler(req, res) };
  }

  function gateWith(client: unknown) {
    mockGate.mockImplementation(async () => ({ adminEmail: "a@dlogos.xyz", serviceClient: client }));
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "info").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it("writes only share_overrides into the existing page_config, and strips blanks", async () => {
    const { client, calls } = makeClient({ current: { sections: [{ id: "hero", visible: true, order: 0 }] } });
    gateWith(client);

    const { res, done } = run({
      kind: "podcast",
      podcastId: PODCAST_ID,
      overrides: { podcastImageUrl: "https://x/a.jpg", speakerImageUrl: " " },
    });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.message).toBe("Share images saved for this page. Its cards redraw with the change.");
    expect(body.data.share_overrides).toEqual({ podcastImageUrl: "https://x/a.jpg" });

    const write = calls.find((c) => c.update);
    expect(write?.table).toBe("podcasts");
    expect(write?.update).toEqual({
      page_config: {
        sections: [{ id: "hero", visible: true, order: 0 }],
        share_overrides: { podcastImageUrl: "https://x/a.jpg" },
      },
    });
    expect(write?.eq).toEqual([["id", PODCAST_ID]]);
  });

  it("REMOVES the key when every override is blank, rather than storing an empty object", async () => {
    const { client, calls } = makeClient({ current: { sections: [], share_overrides: { podcastImageUrl: "https://x/old.jpg" } } });
    gateWith(client);

    const { res, done } = run({ kind: "speaker", profileId: PROFILE_ID, overrides: { speakerImageUrl: "", podcastImageUrl: "   " } });
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.share_overrides).toBeNull();

    const write = calls.find((c) => c.update);
    expect(write?.table).toBe("profiles");
    expect(write?.update).toEqual({ page_config: { sections: [] } });
    expect(Object.keys((write?.update as { page_config: Record<string, unknown> }).page_config)).not.toContain("share_overrides");
    expect(write?.eq).toEqual([["id", PROFILE_ID]]);
  });

  it("upserts the nomination row on its (podcast, nominee) identity", async () => {
    const { client, calls } = makeClient({ current: null });
    gateWith(client);

    const { res, done } = run({
      kind: "nomination",
      podcastId: PODCAST_ID,
      profileId: PROFILE_ID,
      overrides: { backgroundUrl: "https://x/bg.jpg" },
    });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.upsert);
    expect(write?.table).toBe("podcast_nomination_metadata");
    expect(write?.upsert?.values).toEqual({
      podcast_id: PODCAST_ID,
      nominee_profile_id: PROFILE_ID,
      page_config: { share_overrides: { backgroundUrl: "https://x/bg.jpg" } },
    });
    expect(write?.upsert?.opts).toEqual({ onConflict: "podcast_id,nominee_profile_id" });
  });

  it("sweeps no storage: the cards' keys carry the overrides' revision, so a save is a new key", async () => {
    const { client } = makeClient();
    gateWith(client);
    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, overrides: { ctaLabel: "Vote" } });
    await done;
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).message).toMatch(/redraw with the change/);
  });

  /**
   * The page's stored images state the overrides and live at fixed addresses, so a save
   * redraws them (overwriting in place); without it they would show the old images.
   */
  it("redraws the page's stored images after a save", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "speaker", profileId: PROFILE_ID, overrides: { speakerImageUrl: "https://cdn/x.jpg" } });
    await done;
    expect(res._getStatusCode()).toBe(200);
    expect(mockRedraw).toHaveBeenCalledWith(expect.objectContaining({ kind: "speaker", profileId: PROFILE_ID }));
  });

  it("drops a stored share_overrides that no longer validates rather than rewriting it", async () => {
    const { client, calls } = makeClient({
      current: { sections: [], share_overrides: { legacyKey: "https://x/old.jpg" } },
    });
    gateWith(client);

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, overrides: { podcastImageUrl: "https://x/a.jpg" } });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.update);
    expect(write?.update).toEqual({
      page_config: { sections: [], share_overrides: { podcastImageUrl: "https://x/a.jpg" } },
    });
    expect(console.warn).toHaveBeenCalled();
  });

  it("rejects a non-admin without touching the database", async () => {
    const { client, calls } = makeClient({});
    mockGate.mockImplementation(async (_req: NextApiRequest, res: NextApiResponse) => {
      res.status(403).json({ success: false, error: "Admin access required" });
      return null;
    });

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, overrides: {} });
    await done;

    expect(res._getStatusCode()).toBe(403);
    expect(calls).toHaveLength(0);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("400s when the refs do not match the kind, or an override is not an http URL", async () => {
    const { client } = makeClient({});
    gateWith(client);

    for (const body of [
      { kind: "podcast", profileId: PROFILE_ID, overrides: {} },
      { kind: "nomination", podcastId: PODCAST_ID, overrides: {} },
      { kind: "podcast", podcastId: PODCAST_ID, overrides: { speakerImageUrl: "javascript:alert(1)" } },
      { kind: "podcast", podcastId: PODCAST_ID, overrides: { nope: "https://x/a.jpg" } },
      { kind: "podcast", podcastId: "not-a-uuid", overrides: {} },
    ]) {
      const { res, done } = run(body);
      await done;
      expect(res._getStatusCode()).toBe(400);
      const parsed = JSON.parse(res._getData());
      expect(parsed.success).toBe(false);
      expect(parsed.message).toBeTruthy();
    }
  });

  it("reports a write failure without leaking the driver message", async () => {
    const { client } = makeClient({ current: {}, writeError: { message: "duplicate key value violates unique constraint pk_x" } });
    gateWith(client);

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, overrides: { podcastImageUrl: "https://x/a.jpg" } });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    expect(body.error).toBe("save_failed");
    expect(body.message).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain("duplicate key");
  });
});
