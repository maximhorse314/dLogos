/** @jest-environment node */
// Nomination favorites are keyed by (profile_id, podcast_id, nominee_profile_id)
// — the same profile-keyed pair nomination_signatures uses — so X-less nominees
// work. The write route resolves a slug-or-handle identifier; POST is
// idempotent (auto-favorite on vote can race the manual star).
jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn().mockResolvedValue({ success: true }),
  withPublicReadApi: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/utils/authServer", () => ({
  getAllAuthUserProfileId: jest.fn().mockResolvedValue("user-1"),
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
}));

import { createMocks } from "node-mocks-http";
import * as favoritesWriteHandlerRoute from "@/app/api/v2/nominations/favorites/route";
import * as favoritesReadHandlerRoute from "@/app/api/v2/nominations/favorites/[userId]/route";
import { ensureNominationFavorite } from "@/services/nominationFavoriteService";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const favoritesWriteHandler = routeAsPagesHandler(favoritesWriteHandlerRoute);
const favoritesReadHandler = routeAsPagesHandler(favoritesReadHandlerRoute);

const resolveMock = resolveNomineeIdentifier as jest.Mock;

const DON = { id: "don-id", slug: "don-lemon-52dde6", x_handle: null };
const POD_ID = "7c6f9f0e-4c1a-4b6e-9a51-0f4a26f3d111";
const USER_ID = "1e8e35ce-9df6-4bbd-9a03-93f2cf2ecad9";

interface RecordedCall {
  table: string;
  method: string;
  args: unknown[];
}

interface DbConfig {
  single?: Array<{ data: unknown; error: unknown }>;
  maybeSingle?: Array<{ data: unknown; error: unknown }>;
  lists?: Array<{ data: unknown; error: unknown; count?: number }>;
}

function mockDb(cfg: DbConfig) {
  const calls: RecordedCall[] = [];
  const inserts: unknown[] = [];
  const singleQ = [...(cfg.single ?? [])];
  const maybeQ = [...(cfg.maybeSingle ?? [])];
  const listQ = [...(cfg.lists ?? [])];

  function chain(table: string) {
    const c: Record<string, unknown> = {
      then(onFulfilled: (v: unknown) => unknown, onRejected: (e: unknown) => unknown) {
        return Promise.resolve(listQ.shift() ?? { data: [], error: null }).then(
          onFulfilled,
          onRejected,
        );
      },
      single: () => Promise.resolve(singleQ.shift() ?? { data: null, error: null }),
      maybeSingle: () => Promise.resolve(maybeQ.shift() ?? { data: null, error: null }),
      insert: (arg: unknown) => {
        inserts.push(arg);
        calls.push({ table, method: "insert", args: [arg] });
        return c;
      },
    };
    for (const m of ["select", "eq", "in", "order", "range", "delete"]) {
      c[m] = (...args: unknown[]) => {
        calls.push({ table, method: m, args });
        return c;
      };
    }
    return c;
  }

  const client = {
    from: (table: string) => chain(table),
  };
  (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
  return { calls, inserts };
}

const favoriteEqFilters = (calls: RecordedCall[], column: string) =>
  calls.filter(
    (c) =>
      c.table === "nomination_favorites" &&
      c.method === "eq" &&
      c.args[0] === column,
  );

beforeEach(() => {
  jest.clearAllMocks();
  resolveMock.mockResolvedValue(DON);
});

describe("POST /api/v2/nominations/favorites", () => {
  it("resolves the nominee and inserts a (profile, podcast, nominee) favorite", async () => {
    const inserted = {
      id: "fav-1",
      profile_id: "user-1",
      podcast_id: POD_ID,
      nominee_profile_id: "don-id",
    };
    const { inserts } = mockDb({
      single: [
        { data: { id: "user-1" }, error: null },
        { data: { id: POD_ID }, error: null },
        { data: inserted, error: null },
      ],
      maybeSingle: [{ data: null, error: null }],
    });

    const { req, res } = createMocks({
      method: "POST",
      body: { podcast_id: POD_ID, identifier: DON.slug },
    });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(201);
    expect(resolveMock).toHaveBeenCalledWith(DON.slug);
    expect(inserts[0]).toEqual({
      profile_id: "user-1",
      podcast_id: POD_ID,
      nominee_profile_id: "don-id",
    });
  });

  it("is idempotent: returns 200 with the existing favorite on duplicate", async () => {
    const existing = { id: "fav-1", profile_id: "user-1" };
    const { inserts } = mockDb({
      single: [
        { data: { id: "user-1" }, error: null },
        { data: { id: POD_ID }, error: null },
      ],
      maybeSingle: [{ data: existing, error: null }],
    });

    const { req, res } = createMocks({
      method: "POST",
      body: { podcast_id: POD_ID, identifier: DON.slug },
    });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    expect(inserts).toHaveLength(0);
  });

  it("404s for an unknown nominee identifier", async () => {
    mockDb({ single: [{ data: { id: "user-1" }, error: null }] });
    resolveMock.mockResolvedValue(null);

    const { req, res } = createMocks({
      method: "POST",
      body: { podcast_id: POD_ID, identifier: "nobody" },
    });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(404);
  });

  it("404s for an unknown podcast", async () => {
    mockDb({
      single: [
        { data: { id: "user-1" }, error: null },
        { data: null, error: { message: "not found" } },
      ],
    });

    const { req, res } = createMocks({
      method: "POST",
      body: { podcast_id: POD_ID, identifier: DON.slug },
    });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(404);
  });
});

describe("DELETE /api/v2/nominations/favorites", () => {
  it("deletes by the (profile, podcast, nominee) triple", async () => {
    const { calls } = mockDb({
      single: [{ data: { id: "user-1" }, error: null }],
      maybeSingle: [{ data: { id: "fav-1" }, error: null }],
    });

    const { req, res } = createMocks({
      method: "DELETE",
      body: { podcast_id: POD_ID, identifier: DON.slug },
    });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    expect(calls.some((c) => c.table === "nomination_favorites" && c.method === "delete")).toBe(true);
    expect(favoriteEqFilters(calls, "nominee_profile_id").length).toBeGreaterThan(0);
    expect(favoriteEqFilters(calls, "podcast_id").length).toBeGreaterThan(0);
  });

  it("404s when the favorite does not exist", async () => {
    mockDb({
      single: [{ data: { id: "user-1" }, error: null }],
      maybeSingle: [{ data: null, error: null }],
    });

    const { req, res } = createMocks({
      method: "DELETE",
      body: { podcast_id: POD_ID, identifier: DON.slug },
    });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(404);
  });
});

describe("GET /api/v2/nominations/favorites/[userId]", () => {
  it("single-check (?podcast_id&identifier) returns the enriched favorite", async () => {
    const favRow = {
      id: "fav-1",
      profile_id: USER_ID,
      podcast_id: POD_ID,
      nominee_profile_id: "don-id",
      created_at: "2026-07-22T00:00:00Z",
      updated_at: "2026-07-22T00:00:00Z",
    };
    mockDb({
      single: [{ data: { id: USER_ID }, error: null }],
      maybeSingle: [
        { data: favRow, error: null },
        { data: { id: POD_ID, name: "SRS", slug: "srs", image_url: null }, error: null },
        { data: { id: "don-id", slug: DON.slug, first_name: "Don", last_name: "Lemon", x_handle: null, image_url: null }, error: null },
      ],
    });

    const { req, res } = createMocks({
      method: "GET",
      query: { userId: USER_ID, podcast_id: POD_ID, identifier: DON.slug },
    });
    await favoritesReadHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.nominee.slug).toBe(DON.slug);
    expect(body.data.podcast.slug).toBe("srs");
  });

  it("single-check 404s when not favorited", async () => {
    mockDb({
      single: [{ data: { id: USER_ID }, error: null }],
      maybeSingle: [{ data: null, error: null }],
    });

    const { req, res } = createMocks({
      method: "GET",
      query: { userId: USER_ID, podcast_id: POD_ID, identifier: DON.slug },
    });
    await favoritesReadHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(404);
  });

  it("lists favorites enriched with podcast + nominee", async () => {
    const favRow = {
      id: "fav-1",
      profile_id: USER_ID,
      podcast_id: POD_ID,
      nominee_profile_id: "don-id",
      created_at: "2026-07-22T00:00:00Z",
      updated_at: "2026-07-22T00:00:00Z",
    };
    mockDb({
      single: [{ data: { id: USER_ID }, error: null }],
      lists: [
        { data: null, error: null, count: 1 },
        { data: [favRow], error: null },
        { data: [{ id: POD_ID, name: "SRS", slug: "srs", image_url: null }], error: null },
        { data: [{ id: "don-id", slug: DON.slug, first_name: "Don", last_name: "Lemon", x_handle: null, image_url: null }], error: null },
      ],
    });

    const { req, res } = createMocks({
      method: "GET",
      query: { userId: USER_ID },
    });
    await favoritesReadHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.favorites).toHaveLength(1);
    expect(body.data.favorites[0].podcast.slug).toBe("srs");
    expect(body.data.favorites[0].nominee.first_name).toBe("Don");
    expect(body.data.pagination.total_count).toBe(1);
  });
});

describe("ensureNominationFavorite", () => {
  it("upserts with conflict-ignore on the identity triple", async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const client = { from: jest.fn(() => ({ upsert })) };

    await ensureNominationFavorite(client as never, {
      profileId: "user-1",
      podcastId: POD_ID,
      nomineeProfileId: "don-id",
    });

    expect(client.from).toHaveBeenCalledWith("nomination_favorites");
    expect(upsert).toHaveBeenCalledWith(
      {
        profile_id: "user-1",
        podcast_id: POD_ID,
        nominee_profile_id: "don-id",
      },
      { onConflict: "profile_id,podcast_id,nominee_profile_id", ignoreDuplicates: true },
    );
  });

  it("throws when the write fails so callers can log it", async () => {
    const upsert = jest.fn().mockResolvedValue({ error: { message: "boom" } });
    const client = { from: jest.fn(() => ({ upsert })) };

    await expect(
      ensureNominationFavorite(client as never, {
        profileId: "user-1",
        podcastId: POD_ID,
        nomineeProfileId: "don-id",
      }),
    ).rejects.toBeTruthy();
  });
});
