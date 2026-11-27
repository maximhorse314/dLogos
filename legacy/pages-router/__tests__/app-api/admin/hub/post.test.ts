import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/post/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
jest.mock("@/services/opsRunner", () => ({ submitMilestonePost: jest.fn() }));
import { requireAdmin } from "@/lib/api/adminGate";
import { submitMilestonePost } from "@/services/opsRunner";
const mockGate = requireAdmin as jest.Mock;
const mockSubmit = submitMilestonePost as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The property that matters most is what this route CANNOT do: it only ever
 * sends `manual`. The worker also accepts `eventIds`, and a route that passed
 * those would be a hand-operated way to flush the pending backlog past the
 * posting switch.
 */
describe("/api/v2/admin/hub/post", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  function run(body: Record<string, unknown>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body,
      url: "/api/v2/admin/hub/post",
    });
    return { res, done: handler(req, res) };
  }

  const base = {
    kind: "nomination",
    podcastId: PODCAST_ID,
    profileId: PROFILE_ID,
    ruleKey: "nomination.votes",
    text: "12 fans want @saylor on JRE.",
    cardUrl: "https://cdn.dlogos.xyz/card.jpg",
    test: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: {} });
    mockSubmit.mockResolvedValue({ jobId: "job-1", deduped: false });
  });

  it("sends nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run(base);
    await done;
    expect(res._isEndCalled()).toBe(false);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("submits a manual post attributed to the gate, and never event ids", async () => {
    const { res, done } = run(base);
    await done;

    expect(res._getStatusCode()).toBe(202);
    const body = mockSubmit.mock.calls[0][0];
    expect(body.eventIds).toBeUndefined();
    expect(body.manual).toEqual({
      entity: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID },
      ruleKey: "nomination.votes",
      text: "12 fans want @saylor on JRE.",
      cardUrl: "https://cdn.dlogos.xyz/card.jpg",
      test: false,
      postedBy: "ankit@dlogos.xyz",
    });
    const json = JSON.parse(res._getData());
    expect(json.success).toBe(true);
    expect(json.data).toEqual({ jobId: "job-1", deduped: false, test: false });
    expect(json.message).toBe("Queued.");
  });

  it("says so when the post is a rehearsal", async () => {
    const { res, done } = run({ ...base, test: true });
    await done;
    expect(JSON.parse(res._getData()).message).toBe("Queued as a test. Nothing goes to X.");
    expect(mockSubmit.mock.calls[0][0].manual.test).toBe(true);
  });

  it("normalizes an absent rule key and card to null rather than dropping them", async () => {
    const { done } = run({ kind: "podcast", podcastId: PODCAST_ID, text: "Composer post.", test: false });
    await done;
    const manual = mockSubmit.mock.calls[0][0].manual;
    expect(manual.ruleKey).toBeNull();
    expect(manual.cardUrl).toBeNull();
    expect(manual.entity).toEqual({ kind: "podcast", podcastId: PODCAST_ID, profileId: null });
  });

  it("refuses refs that do not match the kind", async () => {
    const { res, done } = run({ ...base, kind: "podcast" });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("refuses an over-length post and says which limit it broke", async () => {
    const { res, done } = run({ ...base, text: "x".repeat(281) });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toMatch(/280 characters/);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("refuses an empty post", async () => {
    const { res, done } = run({ ...base, text: "   " });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("reports a worker that cannot be reached without leaking its message", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockSubmit.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.4:8080"));
    const { res, done } = run(base);
    await done;
    expect(res._getStatusCode()).toBe(502);
    const json = JSON.parse(res._getData());
    expect(json.success).toBe(false);
    expect(json.message).toBe("Couldn't reach the poster. Nothing was sent. Try again.");
    expect(JSON.stringify(json)).not.toContain("ECONNREFUSED");
    expect(errorSpy).toHaveBeenCalledWith("[admin/hub/post] submit failed:", "connect ECONNREFUSED 10.0.0.4:8080");
    errorSpy.mockRestore();
  });
});
