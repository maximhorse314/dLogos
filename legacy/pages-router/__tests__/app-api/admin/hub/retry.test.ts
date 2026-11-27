import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/posts/[id]/retry/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
jest.mock("@/services/opsRunner", () => ({ submitMilestonePost: jest.fn() }));
import { requireAdmin } from "@/lib/api/adminGate";
import { submitMilestonePost } from "@/services/opsRunner";
const mockGate = requireAdmin as jest.Mock;
const mockSubmit = submitMilestonePost as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * Pinned: only `failed` and `ambiguous` can be sent again; the old row keeps its
 * terminal status and its original error (the annotation is appended, never
 * over); the retry is a NEW manual submission carrying the admin's email; and
 * the response tells an admin that retrying an `ambiguous` post may end up as a
 * second one, because the poster refuses to do it automatically for exactly that
 * reason.
 */
describe("/api/v2/admin/hub/posts/[id]/retry", () => {
  const POST_ID = "30000000-0000-4000-8000-000000000003";
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    op: "select" | "update";
    eq: Array<[string, unknown]>;
    values?: Record<string, unknown>;
  }

  function makeClient(row: Record<string, unknown> | null, eventStatus: string | null = null) {
    const calls: Rec[] = [];
    const from = jest.fn((tableName: string) => {
      const rec: Rec = { table: tableName, op: "select", eq: [] };
      calls.push(rec);
      const b: Record<string, unknown> = {
        select: () => b,
        update: (values: Record<string, unknown>) => {
          rec.op = "update";
          rec.values = values;
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        maybeSingle: async () => ({
          data: tableName === "milestone_events" ? (eventStatus ? { status: eventStatus } : null) : row,
          error: null,
        }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  const EVENT_ID = "40000000-0000-4000-8000-000000000004";

  const failedRow = {
    id: POST_ID,
    event_id: null,
    rule_key: "nomination.votes",
    entity_type: "nomination",
    podcast_id: PODCAST_ID,
    profile_id: PROFILE_ID,
    content: "12 fans want @saylor on JRE.",
    card_url: "https://cdn/card.jpg",
    is_test: false,
    status: "failed",
    error: "429 rate limited",
  };

  function run(id: string = POST_ID) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      query: { id },
      url: `/api/v2/admin/hub/posts/${id}/retry`,
    });
    return { res, done: handler(req, res) };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockSubmit.mockResolvedValue({ jobId: "job-9", deduped: false });
  });

  it("sends nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run();
    await done;
    expect(res._isEndCalled()).toBe(false);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("re-submits the row's own text as a manual post from the admin", async () => {
    const { client } = makeClient(failedRow);
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(202);
    const body = mockSubmit.mock.calls[0][0];
    expect(body.eventIds).toBeUndefined();
    expect(body.manual).toEqual({
      entity: { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID },
      ruleKey: "nomination.votes",
      text: "12 fans want @saylor on JRE.",
      cardUrl: "https://cdn/card.jpg",
      test: false,
      postedBy: "ankit@dlogos.xyz",
    });
    expect(JSON.parse(res._getData()).data).toEqual({
      jobId: "job-9",
      deduped: false,
      originalPostId: POST_ID,
      originalStatus: "failed",
    });
  });

  it("leaves the old row's status alone and appends to its error", async () => {
    const { client, calls } = makeClient(failedRow);
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { done } = run();
    await done;

    const write = calls.find((c) => c.op === "update")!;
    expect(Object.keys(write.values!)).toEqual(["error"]);
    expect(write.values!.error).toMatch(/^429 rate limited · retried by ankit@dlogos\.xyz at /);
    expect(write.eq).toEqual([["id", POST_ID]]);
  });

  it("refuses while the linked event is still the poster's to retry", async () => {
    // The send threw before the request left, so the poster left the EVENT
    // pending and the next dispatch will pick it up. A hand retry now is the
    // second copy this whole system exists to avoid.
    for (const status of ["pending", "claimed"]) {
      jest.clearAllMocks();
      const { client, calls } = makeClient({ ...failedRow, event_id: EVENT_ID }, status);
      mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

      const { res, done } = run();
      await done;

      expect(res._getStatusCode()).toBe(409);
      expect(JSON.parse(res._getData()).message).toBe("The poster will retry this one itself. Wait for it to settle.");
      expect(mockSubmit).not.toHaveBeenCalled();
      expect(calls.some((c) => c.op === "update")).toBe(false);
    }
  });

  it("proceeds once the linked event has settled", async () => {
    for (const status of ["done", "failed", "baseline"]) {
      jest.clearAllMocks();
      mockSubmit.mockResolvedValue({ jobId: "job-9", deduped: false });
      const { client } = makeClient({ ...failedRow, event_id: EVENT_ID }, status);
      mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

      const { res, done } = run();
      await done;

      expect(res._getStatusCode()).toBe(202);
      expect(mockSubmit).toHaveBeenCalledTimes(1);
    }
  });

  it("skips the audit note when the submission deduped", async () => {
    // Deduped means an identical job is already in flight and this click sent
    // nothing; a second "retried by" line would count one retry twice.
    mockSubmit.mockResolvedValue({ jobId: "job-9", deduped: true });
    const { client, calls } = makeClient(failedRow);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(202);
    expect(JSON.parse(res._getData()).data.deduped).toBe(true);
    expect(calls.some((c) => c.op === "update")).toBe(false);
  });

  it("keeps a rehearsal a rehearsal", async () => {
    const { client } = makeClient({ ...failedRow, is_test: true });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { done } = run();
    await done;
    expect(mockSubmit.mock.calls[0][0].manual.test).toBe(true);
  });

  it("warns that retrying an ambiguous post may be a second post", async () => {
    const { client } = makeClient({ ...failedRow, status: "ambiguous", error: "socket hang up" });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(202);
    expect(JSON.parse(res._getData()).message).toMatch(/may end up as a second post/);
  });

  it.each(["sent", "posting", "test_mode"])("409s a %s post and sends nothing", async (status) => {
    const { client, calls } = makeClient({ ...failedRow, status });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(409);
    expect(mockSubmit).not.toHaveBeenCalled();
    expect(calls.some((c) => c.op === "update")).toBe(false);
  });

  it("404s a post that is no longer there", async () => {
    const { client } = makeClient(null);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run();
    await done;
    expect(res._getStatusCode()).toBe(404);
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it("reports an unreachable worker without leaking its message, and annotates nothing", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockSubmit.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.4:8080"));
    const { client, calls } = makeClient(failedRow);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(502);
    const json = JSON.parse(res._getData());
    expect(json.message).toBe("Couldn't reach the poster. Nothing was sent. Try again.");
    expect(JSON.stringify(json)).not.toContain("ECONNREFUSED");
    // The annotation is a claim about something that happened; nothing did.
    expect(calls.some((c) => c.op === "update")).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("[admin/hub/retry] POST error:", "connect ECONNREFUSED 10.0.0.4:8080");
    errorSpy.mockRestore();
  });
});
