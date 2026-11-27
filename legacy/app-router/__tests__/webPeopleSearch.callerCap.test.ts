/** @jest-environment node */
/** The per-caller limit is only useful if the caller is TOLD. An automated
 *  client needs a distinct code, the limit, when it resets, and a Retry-After
 *  it can honour -- otherwise it retries into a wall and looks like an outage. */
import type { NextApiRequest, NextApiResponse } from "next";
import { createMocks } from "node-mocks-http";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  getClientIP: jest.fn(() => "203.0.113.7"),
}));
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(() => ({})),
}));

const searchWebPeople = jest.fn();
class WebSearchCallerCapError extends Error {}
class WebSearchCapError extends Error {}
class WebSearchNotConfiguredError extends Error {}
jest.mock("@/services/webPeopleSearch", () => ({
  searchWebPeople: (...a: unknown[]) => searchWebPeople(...a),
  WebSearchCallerCapError,
  WebSearchCapError,
  WebSearchNotConfiguredError,
}));
jest.mock("@/services/webPeopleSearch/log", () => ({
  callerHash: () => "hash123",
  isAppOrigin: () => false, // default tier under test is the external one
}));

const OLD = process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED;
beforeAll(() => { process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "true"; });
afterAll(() => { process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = OLD; });
beforeEach(() => { jest.clearAllMocks(); });

async function run() {
  const handler = routeAsPagesHandler(await import("@/app/api/v2/search/web-people/route"));
  const { req, res } = createMocks({ method: "GET", query: { q: "sam altman" } });
  await handler(req as unknown as NextApiRequest, res as unknown as NextApiResponse);
  return res;
}

describe("per-caller daily limit", () => {
  it("answers 429 with its own code, the limit, the reset time and Retry-After", async () => {
    searchWebPeople.mockRejectedValue(new WebSearchCallerCapError("caller daily limit of 20 reached"));
    const res = await run();

    expect(res._getStatusCode()).toBe(429);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    // A DISTINCT code: "you are out" must be machine-separable from "we are out".
    expect(body.error).toBe("web_people_search_caller_cap");
    expect(body.message).toMatch(/20 web searches/);
    expect(body.message).toMatch(/resets at/i);

    const retryAfter = Number(res.getHeader("Retry-After"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(86400);
    expect(Number(res.getHeader("X-RateLimit-Limit"))).toBe(20);
    expect(Number(res.getHeader("X-RateLimit-Remaining"))).toBe(0);
  });

  it("keeps the platform-wide cap on a different code", async () => {
    searchWebPeople.mockRejectedValue(new WebSearchCapError("daily web search cap reached"));
    const res = await run();
    expect(res._getStatusCode()).toBe(429);
    expect(JSON.parse(res._getData()).error).toBe("web_people_search_cap");
  });

  it("passes the caller bucket to the service", async () => {
    searchWebPeople.mockResolvedValue({ search_id: "x", query: "sam altman", provider: "gemini", people: [], cached: false });
    await run();
    expect(searchWebPeople).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ callerHash: "hash123", callerTier: "external" }),
    );
  });
});
