/** @jest-environment node */
// The /api/v2/speakers/[xHandle]/* routes powered the KOL profile page
// ("Where Fans Want X Next", stats, top fans; the stats and top-fans routes and their
// tests are retired to legacy/pages-router) but validated the path param as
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
// The money totals are Drizzle reads (proven in services/__tests__/pglite): none here.
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/pledges/totals", () => {
  const actual = jest.requireActual("@/lib/pledging/nominationTotals");
  return { fetchNominationPledgeTotals: async () => actual.EMPTY_TOTALS, fetchNominationBoostTotals: async () => actual.EMPTY_BOOST_TOTALS };
});

import { createMocks } from "node-mocks-http";
import * as nominationsHandlerRoute from "@/app/api/v2/speakers/[xHandle]/nominations/route";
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
    rpc: (fn: string) => Promise.resolve({ data: rowsByTable[fn] ?? [], error: null }),
    from(table: string) {
      const chain: Record<string, unknown> = {
        then(onFulfilled: (v: unknown) => unknown, onRejected: (e: unknown) => unknown) {
          return Promise.resolve({ data: rowsByTable[table] ?? [], error: null }).then(
            onFulfilled,
            onRejected,
          );
        },
      };
      for (const m of ["select", "eq", "ilike", "in", "order", "range", "limit", "contains"]) {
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

  it("leaves out a show where the nomination is hidden", async () => {
    mockDb({
      nomination_signatures: [
        { podcast_id: "pod-srs", created_at: "2026-07-21T21:00:00Z" },
        { podcast_id: "pod-hidden", created_at: "2026-07-22T21:00:00Z" },
        { podcast_id: "pod-hidden", created_at: "2026-07-23T21:00:00Z" },
      ],
      podcast_nomination_metadata: [
        { podcast_id: "pod-hidden", nominee_profile_id: DON.id, podcast: { slug: "hidden-show" }, nominee: { slug: DON.slug, x_handle: null } },
      ],
      podcasts: [{ id: "pod-srs", name: "Shawn Ryan Show", slug: "shawn-ryan-show-8d1e5f9a", image_url: null }],
    });

    const { req, res } = createMocks({ method: "GET", query: { xHandle: DON.slug } });
    await nominationsHandler(req as never, res as never);

    const body = JSON.parse(res._getData());
    expect(body.data.nominations.map((n: { podcast_id: string }) => n.podcast_id)).toEqual(["pod-srs"]);
    expect(body.data.pagination.total).toBe(1);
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
