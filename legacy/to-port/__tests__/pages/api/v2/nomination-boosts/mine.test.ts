import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/nomination-boosts/mine";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({
    success: true,
    authResult: { authenticated: true, user: { email: "Fan@Example.com" } },
  })),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { withApiSecurity } from "@/utils/apiSecurity";

const mockClient = createBackendServiceRoleClient as jest.Mock;
const mockSecurity = withApiSecurity as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route: anything under pages/
 * with a page extension becomes a ROUTE, and a test file there ships as one
 * (it broke develop's Vercel build once already, fixed in 1b519e89a). The
 * other API tests still sitting in pages/ are pre-existing and carry the same
 * latent risk.
 *
 * Contract test — `GET /api/v2/nomination-boosts/mine`, the per-user boost read
 * that did not exist. Before it, `nomination_boosts` was only queryable per
 * (podcast, nominee), so nothing could answer "has THIS fan boosted this
 * nomination" without one request per campaign.
 */
describe("GET /api/v2/nomination-boosts/mine", () => {
  const PROFILE_ID = "10000000-0000-4000-8000-000000000001";

  /** Records the filters applied so the test can assert on them, not just on output. */
  function makeClient(opts: {
    profile?: { id: string } | null;
    profileError?: unknown;
    boosts?: unknown[];
    boostsError?: unknown;
  }) {
    const calls: { table: string; eq: Array<[string, unknown]>; not: unknown[][] } = {
      table: "",
      eq: [],
      not: [],
    };
    const from = jest.fn((table: string) => {
      if (table === "profiles") {
        const b: any = {
          select: jest.fn(() => b),
          eq: jest.fn((col: string, val: unknown) => {
            calls.eq.push([col, val]);
            return b;
          }),
          maybeSingle: jest.fn(async () => ({
            data: opts.profile === undefined ? { id: PROFILE_ID } : opts.profile,
            error: opts.profileError ?? null,
          })),
        };
        return b;
      }
      calls.table = table;
      const b: any = {
        select: jest.fn(() => b),
        eq: jest.fn((col: string, val: unknown) => {
          calls.eq.push([col, val]);
          return b;
        }),
        not: jest.fn((...args: unknown[]) => {
          calls.not.push(args);
          return b;
        }),
        order: jest.fn(() => b),
        limit: jest.fn(async () => ({
          data: opts.boosts ?? [],
          error: opts.boostsError ?? null,
        })),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockSecurity.mockImplementation(async () => ({
      success: true,
      authResult: { authenticated: true, user: { email: "Fan@Example.com" } },
    }));
  });

  function run(method: "GET" | "POST" = "GET") {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method });
    return { req, res, done: handler(req, res) };
  }

  it("returns the caller's own boosts", async () => {
    const rows = [
      {
        podcast_id: "p1",
        nominee_profile_id: "n1",
        x_handle: "@a",
        amount_cents: 500,
        paid_at: "2026-08-01T00:00:00Z",
      },
    ];
    const { client } = makeClient({ boosts: rows });
    mockClient.mockReturnValue(client);

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.boosts).toEqual(rows);
  });

  it("scopes to the caller's profile and excludes unpaid checkouts", async () => {
    const { client, calls } = makeClient({ boosts: [] });
    mockClient.mockReturnValue(client);

    await run().done;

    expect(calls.table).toBe("nomination_boosts");
    // Email lookup is case-insensitive; the boost read is keyed on profile_id.
    expect(calls.eq).toContainEqual(["email", "fan@example.com"]);
    expect(calls.eq).toContainEqual(["profile_id", PROFILE_ID]);
    // A started-but-abandoned checkout has no paid_at. Counting it would tell a
    // fan they had boosted when no money ever moved.
    expect(calls.not).toContainEqual(["paid_at", "is", null]);
  });

  it("returns an empty list, not an error, when the caller has no profile row", async () => {
    const { client } = makeClient({ profile: null });
    mockClient.mockReturnValue(client);

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.boosts).toEqual([]);
  });

  it("rejects a caller whose identity carries no email", async () => {
    mockSecurity.mockImplementation(async () => ({
      success: true,
      authResult: { authenticated: true },
    }));
    mockClient.mockReturnValue(makeClient({}).client);

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(401);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    // Envelope rule: a developer-facing code AND a user-facing message.
    expect(body.error).toBe("no_caller_email");
    expect(body.message).toBeTruthy();
  });

  it("fails loudly rather than reporting zero boosts when the query errors", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ boostsError: { message: "boom" } });
    mockClient.mockReturnValue(client);

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    // The raw driver message must never cross the network.
    expect(JSON.stringify(body)).not.toContain("boom");
    expect(errorSpy).toHaveBeenCalledWith("[boosts/mine] boost query failed:", { message: "boom" });
    errorSpy.mockRestore();
  });

  it("refuses a non-GET method", async () => {
    const { res, done } = run("POST");
    await done;
    expect(res._getStatusCode()).toBe(405);
  });
});
