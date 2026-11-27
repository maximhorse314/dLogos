import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/topics/engagement";

// Mock dependencies
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
}));

jest.mock("@/utils/authServer", () => ({
  getAllAuthUserProfileId: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data }),
  errorResponse: (message: string) => ({ success: false, error: message }),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/authServer";

let mockSupabaseClient: Record<string, jest.Mock>;

const createMockSupabaseClient = () => {
  const client: Record<string, jest.Mock> = {
    from: jest.fn(),
    select: jest.fn(),
    eq: jest.fn(),
    ilike: jest.fn(),
    in: jest.fn(),
    or: jest.fn(),
  };

  // Chain all methods back to the client
  Object.values(client).forEach(fn => {
    fn.mockReturnValue(client);
  });

  return client;
};

mockSupabaseClient = createMockSupabaseClient();
(createBackendSupabaseClient as jest.Mock).mockReturnValue(mockSupabaseClient);

describe("GET /api/v2/topics/engagement", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabaseClient = createMockSupabaseClient();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(mockSupabaseClient);
  });

  it("returns 405 for non-GET methods", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST" as RequestMethod,
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(405);
    const data = JSON.parse(res._getData());
    expect(data.error).toContain("Not Allowed");
  });

  it("returns empty engagements when nominations parameter is missing", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: {},
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    const data = JSON.parse(res._getData());
    expect(data.error).toContain("nominations query parameter is required");
  });

  it("returns 400 for invalid nominations format", async () => {
    (getAllAuthUserProfileId as jest.Mock).mockResolvedValue("user-123");

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { nominations: "invalid-format" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    const data = JSON.parse(res._getData());
    expect(data.error).toContain("Invalid nominations format");
  });

  it("returns empty engagements when user is not authenticated", async () => {
    (getAllAuthUserProfileId as jest.Mock).mockRejectedValue(new Error("Not authenticated"));

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { nominations: "pod1:handle1,pod1:handle2" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const data = JSON.parse(res._getData());
    expect(data.success).toBe(true);
    expect(data.data.engagements).toEqual({});
  });

  it("returns empty engagements when userId is null", async () => {
    (getAllAuthUserProfileId as jest.Mock).mockResolvedValue(null);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { nominations: "pod1:handle1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const data = JSON.parse(res._getData());
    expect(data.success).toBe(true);
    expect(data.data.engagements).toEqual({});
  });

  it("returns 400 when more than 50 nominations are requested", async () => {
    (getAllAuthUserProfileId as jest.Mock).mockResolvedValue("user-123");

    // Create 51 nominations
    const nominations = Array.from({ length: 51 }, (_, i) => `pod${i}:handle${i}`).join(",");

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { nominations },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    const data = JSON.parse(res._getData());
    expect(data.error).toContain("Maximum 50 nominations");
  });

  it("returns engagement status for authenticated user who created a topic", async () => {
    (getAllAuthUserProfileId as jest.Mock).mockResolvedValue("user-123");

    // Mock Supabase to return that user created 1 topic
    mockSupabaseClient.from.mockImplementation(() => ({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          ilike: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ count: 1, error: null }),
          }),
        }),
      }),
    }));

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { nominations: "pod1:handle1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const data = JSON.parse(res._getData());
    expect(data.success).toBe(true);
    expect(data.data.engagements).toBeDefined();
    expect(data.data.engagements["pod1:handle1"]).toBe(true);
  });

  it("returns false engagement when user has not engaged", async () => {
    (getAllAuthUserProfileId as jest.Mock).mockResolvedValue("user-123");

    // Mock Supabase to return no created topics and no topics to vote on
    mockSupabaseClient.from.mockImplementation(() => ({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          ilike: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ count: 0, data: [], error: null }),
          }),
        }),
      }),
    }));

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { nominations: "pod1:handle1" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const data = JSON.parse(res._getData());
    expect(data.success).toBe(true);
    expect(data.data.engagements["pod1:handle1"]).toBe(false);
  });
});
