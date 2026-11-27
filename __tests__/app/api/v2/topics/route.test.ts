/** @jest-environment node */
// The topics route's HTTP-only cases (method, auth, schema, a failed read). Its reads run on PGlite
// through the service: services/__tests__/pglite/topics.pglite.ts.
import { callRoute, closeContractServer, type RouteModule } from "@/__tests__/helpers/apiRoute";

const listTopicsWithStats = jest.fn();
const countTopicTabs = jest.fn();
const createTopic = jest.fn();
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/topics", () => ({
  listTopicsWithStats: (...a: unknown[]) => listTopicsWithStats(...a),
  countTopicTabs: (...a: unknown[]) => countTopicTabs(...a),
  createTopic: (...a: unknown[]) => createTopic(...a),
}));

const route = require("@/app/api/v2/topics/route") as RouteModule;
const PODCAST = "10000000-0000-4000-8000-000000000001";

let ip = 0;
async function call(method: "GET" | "POST", query = "", body?: unknown) {
  const out = await callRoute(route, {
    method,
    path: `/api/v2/topics${query}`,
    headers: { "x-forwarded-for": `10.31.0.${++ip}`, origin: "https://podcastshaper.com", ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: out.status, body: JSON.parse(out.body) };
}

afterAll(async () => {
  await closeContractServer();
});
beforeEach(() => jest.clearAllMocks());

describe("/api/v2/topics", () => {
  it("answers a page of topics with the filter's total", async () => {
    listTopicsWithStats.mockResolvedValueOnce([{ id: "t1" }]);
    countTopicTabs.mockResolvedValueOnce({ all: 3, statements: 2, questions: 1, featured: 0 });
    const out = await call("GET", `?podcast_id=${PODCAST}&type=question&limit=1`);
    expect(out).toEqual({
      status: 200,
      body: { success: true, data: { topics: [{ id: "t1" }], pagination: { page: 1, limit: 1, total_count: 1, total_pages: 1 } }, message: undefined, error: null },
    });
    expect(listTopicsWithStats).toHaveBeenCalledWith({}, expect.objectContaining({ podcastId: PODCAST, type: "question", limit: 1, offset: 0, userId: null }));
  });

  it("refuses a bad query and a POST without the fan's token", async () => {
    expect((await call("GET", "?podcast_id=nope")).status).toBe(400);
    expect(await call("POST", "", { podcast_id: PODCAST, title: "A topic" })).toMatchObject({ status: 401, body: { success: false, error: "sign_in" } });
    expect(createTopic).not.toHaveBeenCalled();
  });

  it("answers a failed read with 500 and no internals", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => undefined);
    listTopicsWithStats.mockRejectedValueOnce(new Error("relation does not exist"));
    countTopicTabs.mockResolvedValueOnce({ all: 0, statements: 0, questions: 0, featured: 0 });
    const out = await call("GET", `?podcast_id=${PODCAST}`);
    expect(out).toMatchObject({ status: 500, body: { success: false, error: "internal" } });
    expect(JSON.stringify(out.body)).not.toContain("relation");
    quiet.mockRestore();
  });
});
