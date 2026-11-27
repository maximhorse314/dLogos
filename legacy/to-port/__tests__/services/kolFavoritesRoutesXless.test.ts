/** @jest-environment node */
// KOL favorites must work for X-less speakers: the routes resolve a
// slug-or-handle identifier and key rows by speaker_profile_id (the
// migration-backed canonical column), never by x_handle alone.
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
import * as favoritesWriteHandlerRoute from "@/app/api/v2/kols/favorites/route";
import * as favoritesReadHandlerRoute from "@/app/api/v2/kols/favorites/[userId]/route";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const favoritesWriteHandler = routeAsPagesHandler(favoritesWriteHandlerRoute);
const favoritesReadHandler = routeAsPagesHandler(favoritesReadHandlerRoute);

const resolveMock = resolveNomineeIdentifier as jest.Mock;

const DON = { id: "don-id", slug: "don-lemon-52dde4", x_handle: null };

interface RecordedCall {
  table: string;
  method: string;
  args: unknown[];
}

interface DbConfig {
  single?: Array<{ data: unknown; error: unknown }>;
  maybeSingle?: Array<{ data: unknown; error: unknown }>;
  lists?: Array<{ data: unknown; error: unknown }>;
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
    for (const m of ["select", "eq", "in", "or", "order", "range", "delete"]) {
      c[m] = (...args: unknown[]) => {
        calls.push({ table, method: m, args });
        return c;
      };
    }
    return c;
  }

  const client = {
    from: (table: string) => chain(table),
    rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
  };
  (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
  return { calls, inserts, rpc: client.rpc };
}

const speakerIdFilters = (calls: RecordedCall[]) =>
  calls.filter(
    (c) =>
      c.table === "speaker_favorites" &&
      c.method === "eq" &&
      c.args[0] === "speaker_profile_id",
  );

beforeEach(() => {
  jest.clearAllMocks();
  resolveMock.mockResolvedValue(DON);
});

describe("POST /api/v2/kols/favorites (X-less, slug identifier)", () => {
  it("resolves the slug and inserts a profile-keyed favorite with NULL handle", async () => {
    const inserted = {
      id: "fav-1",
      profile_id: "user-1",
      speaker_profile_id: "don-id",
      x_handle: null,
      comment: null,
    };
    const { calls, inserts } = mockDb({
      single: [{ data: { id: "user-1" }, error: null }, { data: inserted, error: null }],
      maybeSingle: [{ data: null, error: null }],
    });

    const { req, res } = createMocks({
      method: "POST",
      body: { identifier: DON.slug },
    });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(201);
    expect(resolveMock).toHaveBeenCalledWith(DON.slug);
    expect(inserts[0]).toEqual({
      profile_id: "user-1",
      speaker_profile_id: "don-id",
      x_handle: null,
      comment: null,
    });
    expect(speakerIdFilters(calls).length).toBeGreaterThan(0);
  });

  it("404s for an unknown identifier", async () => {
    mockDb({ single: [{ data: { id: "user-1" }, error: null }] });
    resolveMock.mockResolvedValue(null);

    const { req, res } = createMocks({ method: "POST", body: { identifier: "nobody" } });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(404);
  });

  it("still accepts the legacy x_handle body", async () => {
    resolveMock.mockResolvedValue({ id: "bob-id", slug: "bob-slug", x_handle: "@bob" });
    const { inserts } = mockDb({
      single: [
        { data: { id: "user-1" }, error: null },
        { data: { id: "fav-2" }, error: null },
      ],
      maybeSingle: [{ data: null, error: null }],
    });

    const { req, res } = createMocks({ method: "POST", body: { x_handle: "@bob" } });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(201);
    expect(resolveMock).toHaveBeenCalledWith("@bob");
    expect(inserts[0]).toMatchObject({ speaker_profile_id: "bob-id", x_handle: "@bob" });
  });
});

describe("DELETE /api/v2/kols/favorites (X-less, slug identifier)", () => {
  it("deletes by speaker_profile_id", async () => {
    const { calls } = mockDb({
      single: [{ data: { id: "user-1" }, error: null }],
      maybeSingle: [{ data: { id: "fav-1" }, error: null }],
    });

    const { req, res } = createMocks({ method: "DELETE", body: { identifier: DON.slug } });
    await favoritesWriteHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    expect(calls.some((c) => c.table === "speaker_favorites" && c.method === "delete")).toBe(true);
    expect(speakerIdFilters(calls).length).toBeGreaterThan(0);
  });
});

describe("GET /api/v2/kols/favorites/[userId]?identifier= (X-less)", () => {
  it("returns the favorite with speaker enrichment for a slug identifier", async () => {
    const favRow = {
      id: "fav-1",
      profile_id: "user-1",
      speaker_profile_id: "don-id",
      x_handle: null,
      comment: null,
      created_at: "2026-07-22T00:00:00Z",
      updated_at: "2026-07-22T00:00:00Z",
    };
    const speakerRow = {
      id: "don-id",
      slug: "don-lemon-52dde4",
      first_name: "Don",
      last_name: "Lemon",
      x_handle: null,
      bio: "Journalist",
      image_url: null,
    };
    const { calls, rpc } = mockDb({
      single: [{ data: { id: "user-1" }, error: null }],
      maybeSingle: [
        { data: favRow, error: null },
        { data: speakerRow, error: null },
      ],
    });

    const { req, res } = createMocks({
      method: "GET",
      query: { userId: "1e8e35ce-9df6-4bbd-9a03-93f2cf2ecad9", identifier: DON.slug },
    });
    await favoritesReadHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.speaker.slug).toBe("don-lemon-52dde4");
    expect(speakerIdFilters(calls).length).toBeGreaterThan(0);
    // Metrics RPC is handle-keyed — must be skipped for X-less speakers.
    expect(rpc).not.toHaveBeenCalled();
  });

  it("404s when the identifier resolves to no speaker", async () => {
    mockDb({ single: [{ data: { id: "user-1" }, error: null }] });
    resolveMock.mockResolvedValue(null);

    const { req, res } = createMocks({
      method: "GET",
      query: { userId: "1e8e35ce-9df6-4bbd-9a03-93f2cf2ecad9", identifier: "nobody" },
    });
    await favoritesReadHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(404);
  });
});
