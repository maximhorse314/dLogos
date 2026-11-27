import { createMocks } from "node-mocks-http";
import handler from "@/legacy/to-port/api/v2/explore/featured-nominations";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(),
}));

jest.mock("@/utils/utils", () => ({
  ...jest.requireActual("@/utils/utils"),
  isDLogosEmail: jest.fn((email: string) => email?.endsWith("@dlogos.xyz")),
}));

import { createBackendServiceRoleClient, createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";

const mockCreateBackendServiceRoleClient = createBackendServiceRoleClient as jest.Mock;
const mockCreateBackendSupabaseClient = createBackendSupabaseClient as jest.Mock;
const mockGetDeepAuthUserIds = getDeepAuthUserIds as jest.Mock;

function makeQueryBuilder(result: any) {
  const builder: any = {
    select: jest.fn(() => builder),
    order: jest.fn(() => builder),
    in: jest.fn(() => builder),
    eq: jest.fn(() => builder),
    or: jest.fn(() => builder),
    single: jest.fn(() => Promise.resolve(result)),
    then: (resolve: any) => Promise.resolve(result).then(resolve),
  };
  return builder;
}

describe("GET /api/v2/explore/featured-nominations", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns empty list when table is empty", async () => {
    mockCreateBackendServiceRoleClient.mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "explore_featured_nominations") return makeQueryBuilder({ data: [], error: null });
        return makeQueryBuilder({ data: [], error: null });
      }),
    });

    const { req, res } = createMocks({ method: "GET" });
    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.nominations).toEqual([]);
  });

  it("returns joined nominations ordered by position", async () => {
    const rows = [
      { position: 1, podcast_id: "pod-1", x_handle: "alice", updated_at: "2026-04-14T00:00:00Z" },
      { position: 2, podcast_id: "pod-2", x_handle: "bob",   updated_at: "2026-04-14T00:00:00Z" },
    ];
    const podcasts = [
      { id: "pod-1", name: "Pod 1", slug: "pod-1", image_url: null },
      { id: "pod-2", name: "Pod 2", slug: "pod-2", image_url: null },
    ];
    const profiles = [
      { id: "prof-1", x_handle: "@alice", first_name: "Alice", last_name: "A", image_url: null, bio: null },
    ];

    const featuredBuilder = makeQueryBuilder({ data: rows, error: null });
    // Per-row count results, returned in the same order rows are iterated (alice then bob).
    const sigCounts = [3, 1];
    let sigCallIdx = 0;

    mockCreateBackendServiceRoleClient.mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "explore_featured_nominations") return featuredBuilder;
        if (table === "podcasts") return makeQueryBuilder({ data: podcasts, error: null });
        if (table === "profiles") return makeQueryBuilder({ data: profiles, error: null });
        if (table === "nomination_signatures") {
          return makeQueryBuilder({ count: sigCounts[sigCallIdx++], error: null });
        }
        return makeQueryBuilder({ data: [], error: null });
      }),
    });

    const { req, res } = createMocks({ method: "GET" });
    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(200);
    expect(featuredBuilder.order).toHaveBeenCalledWith("position", { ascending: true });
    const body = JSON.parse(res._getData());
    expect(body.data.nominations).toHaveLength(2);
    expect(body.data.nominations[0]).toMatchObject({
      x_handle: "alice",
      top_podcast_id: "pod-1",
      votes_count: 3,
      signatures_count: 3,
      // Period count stays at 0 so admin pins never get a heat badge.
      votes_count_period: 0,
      podcast: { id: "pod-1", slug: "pod-1" },
      nominee: { first_name: "Alice" },
    });
    expect(body.data.nominations[1]).toMatchObject({ x_handle: "bob", votes_count: 1 });
  });
});

describe("PUT /api/v2/explore/featured-nominations", () => {
  beforeEach(() => jest.clearAllMocks());

  function setupAuth({ email, profileId }: { email?: string; profileId?: string }) {
    mockGetDeepAuthUserIds.mockResolvedValue({
      supabaseUserId: profileId ? "sup-user" : undefined,
      email,
    });
    mockCreateBackendSupabaseClient.mockReturnValue({
      from: jest.fn(() => makeQueryBuilder({ data: profileId ? { id: profileId, email } : null, error: null })),
    });
  }

  it("rejects non-admin email with 403", async () => {
    setupAuth({ email: "someone@gmail.com", profileId: "prof-1" });
    mockCreateBackendServiceRoleClient.mockReturnValue({ rpc: jest.fn() });

    const { req, res } = createMocks({ method: "PUT", body: { items: [] } });
    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(403);
  });

  it("returns 401 when getDeepAuthUserIds throws", async () => {
    mockGetDeepAuthUserIds.mockRejectedValue(new Error("Auth error: Invalid server token"));
    mockCreateBackendSupabaseClient.mockReturnValue({ from: jest.fn() });
    mockCreateBackendServiceRoleClient.mockReturnValue({ rpc: jest.fn() });

    const { req, res } = createMocks({ method: "PUT", body: { items: [] } });
    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(401);
  });

  it("rejects body with duplicate positions with 400", async () => {
    setupAuth({ email: "admin@dlogos.xyz", profileId: "prof-1" });
    mockCreateBackendServiceRoleClient.mockReturnValue({ rpc: jest.fn() });

    const { req, res } = createMocks({
      method: "PUT",
      body: {
        items: [
          { position: 1, podcast_id: "00000000-0000-0000-0000-000000000001", x_handle: "alice" },
          { position: 1, podcast_id: "00000000-0000-0000-0000-000000000002", x_handle: "bob" },
        ],
      },
    });
    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).error).toMatch(/duplicate position/);
  });

  it("calls RPC and returns joined nominations for admin", async () => {
    setupAuth({ email: "admin@dlogos.xyz", profileId: "prof-1" });

    const rpcResult = [
      { position: 1, podcast_id: "pod-1", x_handle: "alice", updated_at: "2026-04-14T00:00:00Z" },
    ];
    const rpcFn = jest.fn(() => Promise.resolve({ data: rpcResult, error: null }));

    mockCreateBackendServiceRoleClient.mockReturnValue({
      rpc: rpcFn,
      from: jest.fn((table: string) => {
        if (table === "podcasts")
          return makeQueryBuilder({
            data: [{ id: "pod-1", name: "Pod 1", slug: "pod-1", image_url: null }],
            error: null,
          });
        if (table === "profiles")
          return makeQueryBuilder({
            data: [{ id: "p", x_handle: "@alice", first_name: "A", last_name: null, image_url: null, bio: null }],
            error: null,
          });
        return makeQueryBuilder({ data: [], error: null });
      }),
    });

    const { req, res } = createMocks({
      method: "PUT",
      body: {
        items: [
          { position: 1, podcast_id: "00000000-0000-0000-0000-000000000001", x_handle: "alice" },
        ],
      },
    });
    await handler(req as any, res as any);

    expect(rpcFn).toHaveBeenCalledWith(
      "replace_explore_featured_nominations",
      expect.objectContaining({ admin_id: "prof-1" }),
    );
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.nominations[0].x_handle).toBe("alice");
  });
});
