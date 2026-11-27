/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import * as handlerRoute from "@/app/api/v2/profiles/search/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

jest.mock("@/services/elasticsearchClient", () => ({ getElasticsearchClient: () => null }));
jest.mock("@/services/elasticsearchService", () => ({
  isElasticsearchAvailable: jest.fn(() => false),
  indexSpeaker: jest.fn(() => Promise.resolve()),
  searchSpeakers: jest.fn(),
}));

const mockGetUserProfile = jest.fn();
jest.mock("@/services/apify", () => ({
  ApifyService: jest.fn().mockImplementation(() => ({
    getUserProfile: mockGetUserProfile,
  })),
}));

import {
  createBackendServiceRoleClient,
  createBackendSupabaseClient,
} from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockServiceRoleClient = createBackendServiceRoleClient as jest.Mock;
const mockAnonClient = createBackendSupabaseClient as jest.Mock;

// Thenable query builder: every chained method returns the builder; awaiting
// (or calling .single()) resolves to `result`.
function makeQueryBuilder(result: any) {
  const builder: any = {
    select: jest.fn(() => builder),
    or: jest.fn(() => builder),
    ilike: jest.fn(() => builder),
    order: jest.fn(() => builder),
    limit: jest.fn(() => Promise.resolve(result)),
    insert: jest.fn(() => builder),
    single: jest.fn(() => Promise.resolve(result)),
    then: (resolve: any) => Promise.resolve(result).then(resolve),
  };
  return builder;
}

describe("GET /api/v2/profiles/search auto-create", () => {
  beforeEach(() => jest.clearAllMocks());

  it("creates the scraped reserved profile via the service-role client (RLS bypass) and returns it", async () => {
    // The route narrates its fallback and the scrape on console.log, on purpose.
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    // Anon client (used for the public read fallback) finds nothing in the DB.
    mockAnonClient.mockReturnValue({
      from: jest.fn(() => makeQueryBuilder({ data: [], error: null })),
    });

    // Apify successfully scrapes the handle.
    mockGetUserProfile.mockResolvedValue({
      name: "Jeff Barr",
      desc: "Chief Evangelist @AWS",
      avatar: "https://example.com/jeffbarr_normal.jpg",
      sub_count: 237458,
      status: "active",
    });

    // Service-role client performs the insert (bypasses RLS).
    const insertedProfile = {
      id: "new-id",
      first_name: "Jeff",
      last_name: "Barr",
      x_handle: "@jeffbarr",
      bio: "Chief Evangelist @AWS",
      image_url: "https://example.com/jeffbarr.jpg",
      x_follower_count: 237458,
      profile_type: "reserved",
      node_type: "kol",
    };
    const serviceFrom = jest.fn(() => makeQueryBuilder({ data: insertedProfile, error: null }));
    mockServiceRoleClient.mockReturnValue({ from: serviceFrom });

    const { req, res } = createMocks({
      method: "GET",
      query: { x_handle: "@jeffbarr", limit: "12" },
    });

    await handler(req as any, res as any);

    // The insert MUST go through the service-role client, not the anon client.
    expect(mockServiceRoleClient).toHaveBeenCalled();
    expect(serviceFrom).toHaveBeenCalledWith("profiles");

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].x_handle).toBe("@jeffbarr");
    expect(logSpy).toHaveBeenCalledWith("✅ Created profile for @jeffbarr");
    logSpy.mockRestore();
  });
});
