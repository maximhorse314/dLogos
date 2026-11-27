/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/route";

// Mock ApifyService so background scrape calls don't hit real Apify.
const mockGetUserProfile = jest.fn().mockResolvedValue(null);
jest.mock("@/services/apify", () => ({
  ApifyService: jest.fn().mockImplementation(() => ({
    getUserProfile: mockGetUserProfile,
  })),
}));

// The GET's read is `services/nominationCatalysts` (tested on PGlite:
// services/__tests__/pglite/nominationCatalysts.pglite.ts); here it hands back the rows as given.
let mockCatalystRows: Record<string, any>[] = [];
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/nominationCatalysts", () => {
  const { toCatalystProfile } = jest.requireActual("@/services/catalystResearch/catalystRow");
  return {
    listNominationCatalysts: async () => ({
      catalysts: mockCatalystRows.map(({ catalyst_profile, ...row }) => ({
        ...row,
        rally_count: 0,
        catalyst_profile_id: row.catalyst_profile_id ?? null,
        profile: toCatalystProfile(catalyst_profile),
      })),
      total: mockCatalystRows.length,
    }),
  };
});
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn().mockResolvedValue({ id: "profile-1" }),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (message: string) => ({
    success: false,
    error: message,
    data: null,
  }),
}));
jest.mock("@/utils/utils", () => ({
  ...jest.requireActual("@/utils/utils"),
  isDLogosEmail: () => true,
  getHighResTwitterAvatar: (url: string) => url.replace("_normal.", "."),
}));

import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
} from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const MOCK_PODCAST_ID = "00000000-0000-0000-0000-000000000001";
const MOCK_PROFILE_ID = "profile-1";

// ─── Helpers ───────────────────────────────────────────────────────────

interface MockCatalyst {
  id: string;
  podcast_id: string;
  nominee_profile_id: string;
  name: string;
  image_url: string | null;
  social_url: string | null;
  social_links: { platform: string; url: string }[];
  descriptor: string | null;
  comment: string | null;
  supported: boolean;
  support_proof_url: string | null;
  display_order: number;
  created_at: string;
}

function buildCatalyst(
  overrides: Partial<MockCatalyst> = {}
): MockCatalyst {
  return {
    id: "cat-1",
    podcast_id: MOCK_PODCAST_ID,
    nominee_profile_id: MOCK_PROFILE_ID,
    name: "Test Catalyst",
    image_url: null,
    social_url: null,
    social_links: [],
    descriptor: null,
    comment: null,
    supported: false,
    support_proof_url: null,
    display_order: 0,
    created_at: "2025-01-01T00:00:00Z",
    ...overrides,
  };
}

interface SupabaseMockCallbacks {
  /** DB rows returned by nomination_catalysts select */
  catalysts: MockCatalyst[];
}

/**
 * Build a Supabase mock whose query builder chains resolve to the given data.
 * Uses the same pattern as the existing metadata tests: nested objects with
 * terminal methods that return jest.fn().mockResolvedValue(...).
 */
function buildSupabaseMock(callbacks: SupabaseMockCallbacks) {
  mockCatalystRows = callbacks.catalysts as unknown as Record<string, any>[];

  // A thenable that resolves to { data, error } — the pattern Supabase uses
  // so you can `await supabase.from(...).select(...).eq(...).order(...)`.
  function thenable<T>(data: T, error: unknown = null) {
    // The query builder chain: every method returns the builder itself.
    const builder: Record<string, jest.Mock> & { then?: Function } = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data, error }),
      maybeSingle: jest.fn().mockResolvedValue({ data, error }),
    };
    // Make it thenable so `await builder` resolves.
    builder.then = (resolve: Function) => resolve({ data, error });
    return builder;
  }

  const fromImpl = (table: string) => {
    if (table === "nomination_catalysts") {
      // GET: .select("*").eq(...).eq(...).order(...).order(...).order(...)
      // All intermediate methods return the builder; the builder itself is
      // thenable, so `await`ing the chain resolves to { data, error }.
      return thenable(callbacks.catalysts);
    }

    if (table === "nomination_catalyst_rallies") {
      // .select("catalyst_id").in("catalyst_id", ids)
      return thenable([]);
    }

    if (table === "profiles") {
      return thenable({
        email: "admin@dlogos.xyz",
      });
    }

    throw new Error(`Unexpected table: ${table}`);
  };

  return {
    from: jest.fn(fromImpl),
  } as any;
}

const mockedCreateClient = createBackendSupabaseClient as jest.Mock;

// ─── Tests ─────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUserProfile.mockReset().mockResolvedValue(null);
  // The GET also reads the research status (service role); by default there is none.
  (createBackendServiceRoleClient as jest.Mock).mockImplementation(() => {
    const chain: Record<string, jest.Mock> = {};
    chain.select = jest.fn(() => chain);
    chain.eq = jest.fn(() => chain);
    chain.maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    return { from: jest.fn(() => chain) };
  });
});

describe("GET /api/v2/podcasts/[id]/nominations/[xHandle]/catalysts", () => {
  it("returns each catalyst's linked profile and the research status", async () => {
    const catalyst = {
      ...buildCatalyst({ name: "Row Name" }),
      catalyst_profile_id: "p-1",
      catalyst_profile: {
        id: "p-1", slug: "pete-rizzo", first_name: "Pete", last_name: "Rizzo", x_handle: "@pete_rizzo_",
        image_url: null, bio: "Editor.", x_follower_count: 180000,
      },
    };
    mockedCreateClient.mockReturnValue(buildSupabaseMock({ catalysts: [catalyst as never] }));
    const chain: Record<string, jest.Mock> = {};
    chain.select = jest.fn(() => chain);
    chain.eq = jest.fn(() => chain);
    chain.maybeSingle = jest.fn().mockResolvedValue({ data: { status: "running" }, error: null });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValueOnce({ from: jest.fn(() => chain) });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: MOCK_PODCAST_ID, xHandle: "@test" },
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.research_status).toBe("running");
    expect(body.data.catalysts[0].catalyst_profile_id).toBe("p-1");
    expect(body.data.catalysts[0].profile).toMatchObject({ x_handle: "@pete_rizzo_", bio: "Editor.", x_follower_count: 180000 });
  });

  it("returns empty array when no catalysts exist", async () => {
    const supabase = buildSupabaseMock({ catalysts: [] });
    mockedCreateClient.mockReturnValue(supabase);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: MOCK_PODCAST_ID, xHandle: "@test" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.catalysts).toEqual([]);
  });

  it("returns catalysts from the database", async () => {
    const catalyst = buildCatalyst({
      name: "Elon Musk",
      image_url: "https://example.com/avatar.jpg",
      social_links: [{ platform: "x", url: "https://x.com/elonmusk" }],
    });
    const supabase = buildSupabaseMock({ catalysts: [catalyst] });
    mockedCreateClient.mockReturnValue(supabase);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: MOCK_PODCAST_ID, xHandle: "@test" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.catalysts).toHaveLength(1);
    expect(body.data.catalysts[0].name).toBe("Elon Musk");
    expect(body.data.catalysts[0].image_url).toBe(
      "https://example.com/avatar.jpg"
    );
    expect(body.data.catalysts[0].social_links).toEqual([
      { platform: "x", url: "https://x.com/elonmusk" },
    ]);
  });

  it("does NOT trigger re-scrape when catalyst already has image_url", async () => {
    const catalyst = buildCatalyst({
      name: "Has Image",
      image_url: "https://example.com/existing.jpg",
      social_links: [{ platform: "x", url: "https://x.com/hasimage" }],
    });
    const supabase = buildSupabaseMock({ catalysts: [catalyst] });
    mockedCreateClient.mockReturnValue(supabase);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: MOCK_PODCAST_ID, xHandle: "@test" },
    });

    await handler(req, res);

    // Let background scrape settle
    await new Promise((r) => setTimeout(r, 0));

    // Apify should NOT have been called — image already present.
    expect(mockGetUserProfile).not.toHaveBeenCalled();
    expect(res._getStatusCode()).toBe(200);
  });

  it(
    "triggers background re-scrape for catalyst with X link but no image_url",
    async () => {
      const catalyst = buildCatalyst({
        name: "Needs Image",
        image_url: null,
        social_links: [{ platform: "x", url: "https://x.com/needsimage" }],
      });
      const supabase = buildSupabaseMock({ catalysts: [catalyst] });
      mockedCreateClient.mockReturnValue(supabase);

      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: "GET",
        query: { id: MOCK_PODCAST_ID, xHandle: "@test" },
      });

      await handler(req, res);

      // The background scrape runs after response.
      await new Promise((r) => setTimeout(r, 150));

      expect(mockGetUserProfile).toHaveBeenCalledWith("needsimage");
      expect(res._getStatusCode()).toBe(200);

      const body = JSON.parse(res._getData());
      // Response still returns null — scrape happens in background
      expect(body.data.catalysts[0].image_url).toBeNull();
    },
    10_000 // Apify mock may delay
  );

  it("does NOT trigger re-scrape for catalyst without X social link", async () => {
    const catalyst = buildCatalyst({
      name: "No X Link",
      image_url: null,
      social_links: [
        { platform: "linkedin", url: "https://linkedin.com/in/nox" },
      ],
    });
    const supabase = buildSupabaseMock({ catalysts: [catalyst] });
    mockedCreateClient.mockReturnValue(supabase);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: MOCK_PODCAST_ID, xHandle: "@test" },
    });

    await handler(req, res);
    await new Promise((r) => setTimeout(r, 150));

    expect(mockGetUserProfile).not.toHaveBeenCalled();
    expect(res._getStatusCode()).toBe(200);
  });

  it("handles Apify errors in background scrape gracefully", async () => {
    const catalyst = buildCatalyst({
      name: "Flaky Person",
      image_url: null,
      social_links: [{ platform: "x", url: "https://x.com/flaky" }],
    });
    const supabase = buildSupabaseMock({ catalysts: [catalyst] });
    mockedCreateClient.mockReturnValue(supabase);

    mockGetUserProfile.mockRejectedValue(new Error("Apify down"));
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { id: MOCK_PODCAST_ID, xHandle: "@test" },
    });

    // Should NOT throw — the response should still be 200
    await handler(req, res);
    await new Promise((r) => setTimeout(r, 150));

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.catalysts).toHaveLength(1);
    expect(logged).toHaveBeenCalledWith("[catalysts] Apify fetch failed for @flaky:", expect.any(Error));
    logged.mockRestore();
  });
});
