import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/hub/access";

jest.mock("@/lib/api/adminGate", () => ({ readHubAccess: jest.fn() }));
import { readHubAccess } from "@/lib/api/adminGate";

const mockRead = readHubAccess as jest.Mock;
const PODCAST = "10000000-0000-4000-8000-000000000001";
const PROFILE = "20000000-0000-4000-8000-000000000002";

function run(query: Record<string, string>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
  return { res, done: handler(req, res) };
}

beforeEach(() => jest.clearAllMocks());

describe("/api/v2/admin/hub/access", () => {
  it("answers the viewer, never cached", async () => {
    mockRead.mockResolvedValue({ viewer: "manager" });
    const { res, done } = run({ kind: "nomination", podcast: PODCAST, profile: PROFILE });
    await done;
    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData().data).toEqual({ viewer: "manager" });
    expect(res.getHeader("Cache-Control")).toBe("private, no-store");
  });

  it("checks a nomination against its podcast, and a speaker page against none", async () => {
    mockRead.mockResolvedValue({ viewer: null });
    await run({ kind: "nomination", podcast: PODCAST, profile: PROFILE }).done;
    expect(mockRead.mock.calls[0][2].podcastId()).toBe(PODCAST);
    await run({ kind: "speaker", profile: PROFILE }).done;
    expect(mockRead.mock.calls[1][2].podcastId()).toBeNull();
  });

  it("writes nothing when the gate already answered", async () => {
    mockRead.mockResolvedValue(null);
    const { res, done } = run({ kind: "podcast", podcast: PODCAST });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });
});
