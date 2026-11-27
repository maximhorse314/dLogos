import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/hub/managers";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
jest.mock("@/services/podcastManagers", () => ({
  listPodcastManagers: jest.fn(),
  addPodcastManager: jest.fn(),
  removePodcastManager: jest.fn(),
}));
import { requireHubAccess } from "@/lib/api/adminGate";
import { addPodcastManager, listPodcastManagers, removePodcastManager } from "@/services/podcastManagers";

const mockGate = requireHubAccess as jest.Mock;
const PODCAST = "10000000-0000-4000-8000-000000000001";
const PROFILE = "20000000-0000-4000-8000-000000000002";
const client = { tag: "service" };
const ok = (data: unknown, status = 200) => ({ status, body: { success: true, data, message: "done", error: null } });

function run(method: "GET" | "POST" | "DELETE", init: { query?: Record<string, string>; body?: Record<string, unknown> }) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, query: init.query ?? {}, body: init.body });
  return { req, res, done: handler(req, res) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGate.mockResolvedValue({ adminEmail: "host@show.fm", adminUserId: "u1", serviceClient: client, role: "manager" });
});

describe("/api/v2/admin/hub/managers", () => {
  it("does nothing when the gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { done } = run("GET", { query: { kind: "podcast", podcast: PODCAST } });
    await done;
    expect(listPodcastManagers).not.toHaveBeenCalled();
  });

  it("checks the grant against the podcast in the request", async () => {
    (listPodcastManagers as jest.Mock).mockResolvedValue(ok([]));
    const { done } = run("GET", { query: { kind: "podcast", podcast: PODCAST } });
    await done;
    const opts = mockGate.mock.calls[0][2];
    expect(opts.podcastId()).toBe(PODCAST);
  });

  it("lists the podcast's managers", async () => {
    (listPodcastManagers as jest.Mock).mockResolvedValue(ok([{ email: "a@b.co" }]));
    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST } });
    await done;
    expect(listPodcastManagers).toHaveBeenCalledWith(client, PODCAST);
    expect(res._getJSONData().data).toEqual([{ email: "a@b.co" }]);
  });

  it("adds with the gate's email as the author, never the body's", async () => {
    (addPodcastManager as jest.Mock).mockResolvedValue(ok({ email: "new@show.fm" }, 201));
    const { res, done } = run("POST", {
      body: { kind: "podcast", podcastId: PODCAST, email: "new@show.fm", addedByEmail: "someone@else.com" },
    });
    await done;
    expect(addPodcastManager).toHaveBeenCalledWith(client, { podcastId: PODCAST, email: "new@show.fm", addedByEmail: "host@show.fm" });
    expect(res._getStatusCode()).toBe(201);
  });

  it("removes by the query's email", async () => {
    (removePodcastManager as jest.Mock).mockResolvedValue(ok(null));
    const { done } = run("DELETE", { query: { kind: "podcast", podcast: PODCAST, email: "old@show.fm" } });
    await done;
    expect(removePodcastManager).toHaveBeenCalledWith(client, { podcastId: PODCAST, email: "old@show.fm" });
  });

  it("refuses a nomination ref with 400", async () => {
    const { res, done } = run("GET", { query: { kind: "nomination", podcast: PODCAST, profile: PROFILE } });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(listPodcastManagers).not.toHaveBeenCalled();
  });
});
