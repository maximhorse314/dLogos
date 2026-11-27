import handler from "@/legacy/to-port/api/v2/metrics/vote-share-summary";
import { queryPostHog } from "@/legacy/to-port/api/v2/metrics";
import { createMocks } from "node-mocks-http";

jest.mock("@/utils/apiSecurity", () => ({ withPublicReadApi: jest.fn().mockResolvedValue({ success: true }) }));
jest.mock("@/legacy/to-port/api/v2/metrics", () => ({ queryPostHog: jest.fn() }));

const rpc = jest.fn();
jest.mock("@/services/backendAuthService", () => ({ createBackendSupabaseClient: () => ({ rpc }) }));

const mockedQueryPostHog = queryPostHog as jest.Mock;

it("computes the hero ratio and returns the nominations total", async () => {
  mockedQueryPostHog.mockResolvedValue({ results: [[40, 10]] });
  rpc.mockResolvedValue({ data: 123, error: null });

  const { req, res } = createMocks({ method: "GET", query: { duration: "7" } });
  await handler(req as any, res as any);

  expect(res._getStatusCode()).toBe(200);
  const json = JSON.parse(res._getData());
  expect(json.data).toEqual({ totalVotes: 40, totalShares: 10, ratio: 0.25, nominationsTotal: 123 });
  expect(rpc).toHaveBeenCalledWith("get_nominations_total_count", { p_window_days: 7 });
});

it("passes a null window for duration=all", async () => {
  mockedQueryPostHog.mockResolvedValue({ results: [[10, 5]] });
  rpc.mockResolvedValue({ data: 999, error: null });

  const { req, res } = createMocks({ method: "GET", query: { duration: "all" } });
  await handler(req as any, res as any);

  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_nominations_total_count", { p_window_days: null });
});

it("returns a null ratio when there are no votes to divide by", async () => {
  mockedQueryPostHog.mockResolvedValue({ results: [[0, 3]] });
  rpc.mockResolvedValue({ data: 0, error: null });

  const { req, res } = createMocks({ method: "GET", query: {} });
  await handler(req as any, res as any);

  const json = JSON.parse(res._getData());
  expect(json.data.ratio).toBeNull();
  expect(json.data.totalShares).toBe(3);
});

it("500s when the nominations-total RPC errors", async () => {
  const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  mockedQueryPostHog.mockResolvedValue({ results: [[1, 1]] });
  rpc.mockResolvedValue({ data: null, error: new Error("boom") });

  const { req, res } = createMocks({ method: "GET", query: {} });
  await handler(req as any, res as any);

  expect(res._getStatusCode()).toBe(500);
  expect(errorSpy).toHaveBeenCalledWith("[ERROR] vote-share-summary failed:", expect.any(Error));
  errorSpy.mockRestore();
});

it("clamps an out-of-range duration to the 7-day default instead of 400ing", async () => {
  mockedQueryPostHog.mockResolvedValue({ results: [[1, 1]] });
  rpc.mockResolvedValue({ data: 1, error: null });

  const { req, res } = createMocks({ method: "GET", query: { duration: "91" } });
  await handler(req as any, res as any);

  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_nominations_total_count", { p_window_days: 7 });
});
