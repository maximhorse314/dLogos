/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/share-overrides/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockClient = createBackendServiceRoleClient as jest.Mock;
const mockSecurity = withPublicReadApi as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route: anything under pages/
 * with a page extension ships as a ROUTE (g148).
 *
 * The PUBLIC read behind `fetchShareOverrides`. It is public because the
 * generation chokepoint runs in the BROWSER on an anonymous visitor's vote —
 * so it returns ONLY `share_overrides`, never the rest of page_config.
 */
describe("GET /api/v2/share-overrides", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  type Rec = { table: string; select: string; eq: Array<[string, unknown]> };

  function makeClient(
    resolve: (rec: Rec) => Record<string, unknown> | null,
    error?: { message: string }
  ) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, select: "", eq: [] };
      const b: Record<string, unknown> = {
        select: (cols: string) => {
          rec.select = cols;
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        maybeSingle: async () => {
          calls.push(rec);
          return { data: error ? null : resolve(rec), error: error ?? null };
        },
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(query: Record<string, string>, method: "GET" | "POST" = "GET") {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, query, url: "/api/v2/share-overrides" });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockSecurity.mockImplementation(async () => ({ success: true }));
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it("returns a speaker's stored overrides, uncached", async () => {
    const { client } = makeClient((rec) =>
      rec.table === "profiles" ? { id: PROFILE_ID, page_config: { share_overrides: { speakerImageUrl: "https://a/b.jpg" } } } : null
    );
    mockClient.mockReturnValue(client);

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ speakerImageUrl: "https://a/b.jpg" });
    // NOT a 300s CDN entry: the admin PATCH invalidates the cached JPEGs the moment
    // it saves, and a cached "no override" answer served to the regeneration that
    // follows would win the race silently.
    expect(res.getHeader("Cache-Control")).toBe("no-store");
  });

  it("returns null — not 404 — when the entity or the override is absent", async () => {
    const { client } = makeClient(() => null);
    mockClient.mockReturnValue(client);

    const { res, done } = run({ kind: "podcast", podcast: "no-such-show" });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data).toBeNull();
  });

  it("resolves a slug and an @handle to ids before reading the nomination row", async () => {
    const { client, calls } = makeClient((rec) => {
      if (rec.table === "podcasts") return { id: PODCAST_ID, page_config: null };
      if (rec.table === "profiles") {
        // Only the x_handle lookup resolves — the slug attempt misses, as it
        // would for a nominee reached by handle.
        return rec.eq.some(([c]) => c === "x_handle") ? { id: PROFILE_ID, page_config: null } : null;
      }
      return { page_config: { share_overrides: { podcastImageUrl: "https://a/p.jpg" } } };
    });
    mockClient.mockReturnValue(client);

    const { res, done } = run({ kind: "nomination", podcast: "the-show", profile: "@Naval" });
    await done;

    expect(res._getStatusCode()).toBe(200);
    // A nomination also answers its heading — null here, since the row carries none.
    expect(JSON.parse(res._getData()).data).toEqual({ podcastImageUrl: "https://a/p.jpg", customTitle: null });

    expect(calls.find((c) => c.table === "podcasts")?.eq).toEqual([["slug", "the-show"]]);
    // Handle is canonicalized to @lowercase (a14) before it can match.
    expect(calls.some((c) => c.table === "profiles" && c.eq.some(([col, v]) => col === "x_handle" && v === "@naval"))).toBe(true);
    const nom = calls.find((c) => c.table === "podcast_nomination_metadata");
    expect(nom?.eq).toEqual([
      ["podcast_id", PODCAST_ID],
      ["nominee_profile_id", PROFILE_ID],
    ]);
  });

  it("answers a nomination's heading, and an object (never null) when it has no row", async () => {
    const withRow = makeClient((rec) => {
      if (rec.table === "podcasts") return { id: PODCAST_ID, page_config: null };
      if (rec.table === "profiles") return { id: PROFILE_ID, page_config: null };
      return { page_config: null, custom_title: "  Saylor on Rogan " };
    });
    mockClient.mockReturnValue(withRow.client);
    let r = run({ kind: "nomination", podcast: "the-show", profile: "saylor" });
    await r.done;
    expect(JSON.parse(r.res._getData()).data).toEqual({ customTitle: "Saylor on Rogan" });
    expect(withRow.calls.find((c) => c.table === "podcast_nomination_metadata")?.select).toBe("page_config, custom_title");

    mockClient.mockReturnValue(makeClient(() => null).client);
    r = run({ kind: "nomination", podcast: "no-such-show", profile: "nobody" });
    await r.done;
    expect(JSON.parse(r.res._getData()).data).toEqual({ customTitle: null });
  });

  it("never selects more of page_config than it returns", async () => {
    const { client, calls } = makeClient(() => ({ id: PROFILE_ID, page_config: { sections: [{ id: "bio" }], share_overrides: { speakerImageUrl: "https://a/b.jpg" } } }));
    mockClient.mockReturnValue(client);

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    // The row read is allowed to carry the whole column, but the RESPONSE must
    // carry only the override — this is a public route over an admin-written blob.
    expect(JSON.parse(res._getData()).data).toEqual({ speakerImageUrl: "https://a/b.jpg" });
    expect(calls.every((c) => !c.select.includes("*"))).toBe(true);
  });

  it("400s on a missing kind, an unknown kind, or refs that do not match the kind", async () => {
    mockClient.mockReturnValue(makeClient(() => null).client);

    for (const q of [
      {},
      { kind: "speaker" },
      { kind: "banana", profile: PROFILE_ID },
      { kind: "podcast", profile: PROFILE_ID },
      { kind: "nomination", podcast: "the-show" },
    ] as Record<string, string>[]) {
      const { res, done } = run(q);
      await done;
      expect(res._getStatusCode()).toBe(400);
      const body = JSON.parse(res._getData());
      expect(body.success).toBe(false);
      expect(body.error).toBe("bad_request");
      // User-facing, not the developer code echoed back.
      expect(body.message).toBe("Pick a page to load share settings for.");
    }
  });

  it("delegates method rejection to the security wrapper rather than re-checking it", async () => {
    // The old version of this test asserted a 405 from a branch in the handler —
    // and only passed because the wrapper was mocked to wave everything through,
    // i.e. it tested dead code. What actually rejects a non-GET is the wrapper, so
    // what is worth pinning is the contract handed to it.
    mockClient.mockReturnValue(makeClient(() => null).client);
    await run({ kind: "speaker", profile: PROFILE_ID }).done;

    expect(mockSecurity).toHaveBeenCalledTimes(1);
    expect(mockSecurity.mock.calls[0][2]).toMatchObject({ allowedMethods: ["GET", "OPTIONS"] });
  });

  it("bails out when the wrapper has already answered", async () => {
    // The wrapper answers (429 here) and returns no pass, as the real one does.
    mockSecurity.mockImplementation(async (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => unknown } }) =>
      res.status(429).json({ success: false, error: "Too many requests. Please try again later." }));
    const { client } = makeClient(() => null);
    mockClient.mockReturnValue(client);

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    expect(client.from).not.toHaveBeenCalled();
    expect(res._getStatusCode()).toBe(429);
  });

  it("500s on a database error rather than answering 'no override'", async () => {
    // `data: null` is the answer for "nobody set an override", and a caller that
    // believes it bakes the RAW image into a card that has already been overridden.
    // A read that failed must never be reported as a read that found nothing.
    const { client } = makeClient(() => null, { message: "connection reset" });
    mockClient.mockReturnValue(client);

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    expect(body.error).toBe("read_failed");
    expect(body.message).toBe("Could not load share settings right now.");
    expect(JSON.stringify(body)).not.toContain("connection reset");
  });

  it("drops a stored value that no longer validates instead of serving it on", async () => {
    const { client } = makeClient(() => ({
      id: PROFILE_ID,
      page_config: { share_overrides: { speakerImageUrl: "javascript:alert(1)" } },
    }));
    mockClient.mockReturnValue(client);

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data).toBeNull();
    expect(console.warn).toHaveBeenCalled();
  });
});
