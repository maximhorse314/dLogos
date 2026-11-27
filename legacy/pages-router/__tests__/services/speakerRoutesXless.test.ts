/** @jest-environment node */
// The three /api/v2/speakers/[xHandle]/* routes powered the KOL profile page
// ("Where Fans Want X Next", stats, top fans) but validated the path param as
// an X handle and filtered signatures by x_handle — an X-less speaker's slug
// was rejected (400) and their data unreachable. They must resolve
// slug-or-handle and filter by nominee_profile_id.
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
}));

import { createMocks } from "node-mocks-http";
import * as nominationsHandlerRoute from "@/app/api/v2/speakers/[xHandle]/nominations/route";
import statsHandler from "@/pages/api/v2/speakers/[xHandle]/stats";
import topFansHandler from "@/pages/api/v2/speakers/[xHandle]/top-fans";
import {
  createBackendServiceRoleClient,
  createBackendSupabaseClient,
} from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const nominationsHandler = routeAsPagesHandler(nominationsHandlerRoute);

const resolveMock = resolveNomineeIdentifier as jest.Mock;

const DON = { id: "don-id", slug: "don-lemon-52dde4", x_handle: null };

interface RecordedCall {
  table: string;
  method: string;
  args: unknown[];
}

function mockDb(rowsByTable: Record<string, unknown[]>): RecordedCall[] {
  const calls: RecordedCall[] = [];
  const client = {
    from(table: string) {
      const chain: Record<string, unknown> = {
        then(onFulfilled: (v: unknown) => unknown, onRejected: (e: unknown) => unknown) {
          return Promise.resolve({ data: rowsByTable[table] ?? [], error: null }).then(
            onFulfilled,
            onRejected,
          );
        },
      };
      for (const m of ["select", "eq", "ilike", "in", "order", "range"]) {
        chain[m] = (...args: unknown[]) => {
          calls.push({ table, method: m, args });
          return chain;
        };
      }
      return chain;
    },
  };
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);
  (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
  return calls;
}

const profileIdFilters = (calls: RecordedCall[]) =>
  calls.filter(
    (c) =>
      c.table === "nomination_signatures" &&
      c.method === "eq" &&
      c.args[0] === "nominee_profile_id",
  );

const handleFilters = (calls: RecordedCall[]) =>
  calls.filter(
    (c) => c.table === "nomination_signatures" && c.method === "ilike" && c.args[0] === "x_handle",
  );

beforeEach(() => {
  jest.clearAllMocks();
  resolveMock.mockResolvedValue(DON);
});

describe("GET /api/v2/speakers/[xHandle]/nominations (X-less, slug identifier)", () => {
  it("resolves the slug and aggregates by nominee_profile_id", async () => {
    const calls = mockDb({
      nomination_signatures: [
        { podcast_id: "pod-srs", created_at: "2026-07-21T21:00:00Z" },
        { podcast_id: "pod-srs", created_at: "2026-07-22T21:00:00Z" },
      ],
      podcasts: [
        { id: "pod-srs", name: "Shawn Ryan Show", slug: "shawn-ryan-show-8d1e5f9a", image_url: null },
      ],
    });

    const { req, res } = createMocks({ method: "GET", query: { xHandle: DON.slug } });
    await nominationsHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.nominations).toHaveLength(1);
    expect(body.data.nominations[0].podcast_id).toBe("pod-srs");
    expect(body.data.nominations[0].signatures_count).toBe(2);

    expect(resolveMock).toHaveBeenCalledWith(DON.slug);
    expect(profileIdFilters(calls).length).toBeGreaterThan(0);
    expect(handleFilters(calls)).toHaveLength(0);
  });

  it("returns an empty page for an unknown identifier", async () => {
    mockDb({});
    resolveMock.mockResolvedValue(null);

    const { req, res } = createMocks({ method: "GET", query: { xHandle: "nobody-at-all" } });
    await nominationsHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.nominations).toEqual([]);
    expect(body.data.pagination.total).toBe(0);
  });
});

describe("GET /api/v2/speakers/[xHandle]/stats (X-less, slug identifier)", () => {
  it("counts signatures via nominee_profile_id", async () => {
    const calls = mockDb({
      nomination_signatures: [
        { podcast_id: "pod-srs", email: "a@x.com", signer_id: "s1" },
        { podcast_id: "pod-srs", email: "b@x.com", signer_id: "s2" },
        { podcast_id: "pod-jre", email: "a@x.com", signer_id: "s1" },
      ],
    });

    const { req, res } = createMocks({ method: "GET", query: { xHandle: DON.slug } });
    await statsHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.active_nominations).toBe(2);
    expect(body.data.total_signatures).toBe(3);
    expect(body.data.fan_count).toBe(2);

    expect(profileIdFilters(calls).length).toBeGreaterThan(0);
    expect(handleFilters(calls)).toHaveLength(0);
  });

  // PostgREST answers at most 1000 rows (g13). A speaker past that (Saylor on staging has
  // 1,054 votes on 4 shows) read as "1,000 votes on 1 show" on their page and its welcome.
  it("counts every signature past PostgREST's 1000-row page", async () => {
    const rows = [
      ...Array.from({ length: 1000 }, (_, i) => ({ podcast_id: "pod-jre", email: null, signer_id: `s${i}` })),
      ...Array.from({ length: 54 }, (_, i) => ({ podcast_id: ["pod-a", "pod-b", "pod-c"][i % 3], email: null, signer_id: `s${1000 + i}` })),
    ];
    const client = {
      from() {
        let range: [number, number] | null = null;
        let wantsCount = false;
        const chain: Record<string, unknown> = {
          select(_cols: string, opts?: { count?: string }) {
            wantsCount = opts?.count === "exact";
            return chain;
          },
          eq: () => chain,
          order: () => chain,
          range(from: number, to: number) {
            range = [from, to];
            return chain;
          },
          then(onFulfilled: (v: unknown) => unknown, onRejected: (e: unknown) => unknown) {
            const [from, to] = range ?? [0, 999];
            const data = rows.slice(from, Math.min(to + 1, from + 1000));
            return Promise.resolve({ data, error: null, count: wantsCount ? rows.length : null }).then(onFulfilled, onRejected);
          },
        };
        return chain;
      },
    };
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(client);
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);

    const { req, res } = createMocks({ method: "GET", query: { xHandle: DON.slug } });
    await statsHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.total_signatures).toBe(1054);
    expect(body.data.active_nominations).toBe(4);
    expect(body.data.fan_count).toBe(1054);
  });

  it("returns zeros for an unknown identifier", async () => {
    mockDb({});
    resolveMock.mockResolvedValue(null);

    const { req, res } = createMocks({ method: "GET", query: { xHandle: "nobody-at-all" } });
    await statsHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.active_nominations).toBe(0);
    expect(body.data.total_signatures).toBe(0);
    expect(body.data.fan_count).toBe(0);
  });
});

describe("GET /api/v2/speakers/[xHandle]/top-fans (X-less, slug identifier)", () => {
  it("resolves the slug and filters by nominee_profile_id", async () => {
    const calls = mockDb({
      nomination_signatures: [
        {
          signer_id: "s1",
          email: "a@x.com",
          is_public: true,
          first_name: "Fan",
          last_name: "One",
          display_name: "Fan One",
          created_at: "2026-07-21T21:00:00Z",
          signer: { id: "s1", image_url: null, x_handle: "@fanone", first_name: "Fan", last_name: "One" },
        },
      ],
    });

    const { req, res } = createMocks({ method: "GET", query: { xHandle: DON.slug } });
    await topFansHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data.fans)).toBe(true);

    expect(profileIdFilters(calls).length).toBeGreaterThan(0);
    expect(handleFilters(calls)).toHaveLength(0);
  });

  it("returns no fans for an unknown identifier", async () => {
    mockDb({});
    resolveMock.mockResolvedValue(null);

    const { req, res } = createMocks({ method: "GET", query: { xHandle: "nobody-at-all" } });
    await topFansHandler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.fans).toEqual([]);
  });
});
