import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/posts/[id]/mark-posted/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
import { requireAdmin } from "@/lib/api/adminGate";
const mockGate = requireAdmin as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * Pinned: only an `ambiguous` row can be resolved this way (a `failed` one
 * definitely did not go out, so pointing it at a tweet would attribute someone
 * else's post to it), the id is parsed from the URL rather than trusted, and the
 * write re-checks the status so a reconcile sweep wins a race.
 */
describe("/api/v2/admin/hub/posts/[id]/mark-posted", () => {
  const POST_ID = "30000000-0000-4000-8000-000000000003";
  const TWEET_ID = "1234567890123456789";

  interface Rec {
    table: string;
    op: "select" | "update";
    eq: Array<[string, unknown]>;
    values?: Record<string, unknown>;
  }

  function makeClient(row: Record<string, unknown> | null, updated: unknown[] = [{ id: POST_ID }]) {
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
        maybeSingle: async () => ({ data: row, error: null }),
        // The guarded UPDATE now selects, so the mock has to answer with the rows
        // it matched — that answer is the whole point of item 4.
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ data: rec.op === "update" ? updated : null, error: null }).then(resolve),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(body: Record<string, unknown>, id: string = POST_ID) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      query: { id },
      body,
      url: `/api/v2/admin/hub/posts/${id}/mark-posted`,
    });
    return { res, done: handler(req, res) };
  }

  const ambiguous = { id: POST_ID, status: "ambiguous", is_test: false, created_at: "2026-08-18T12:00:00.000Z" };

  /** A `posting` row of a given age. Ten minutes is the stranded line. */
  function posting(minutesOld: number) {
    return {
      id: POST_ID,
      status: "posting",
      is_test: false,
      created_at: new Date(Date.now() - minutesOld * 60 * 1000).toISOString(),
    };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run({ tweetUrl: `https://x.com/dlogosxyz/status/${TWEET_ID}` });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("resolves the row to sent with the parsed id and the admin who vouched", async () => {
    const { client, calls } = makeClient(ambiguous);
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ tweetUrl: `https://x.com/dlogosxyz/status/${TWEET_ID}?s=20` });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.op === "update")!;
    expect(write.table).toBe("milestone_posts");
    expect(write.values).toEqual({ status: "sent", tweet_id: TWEET_ID, posted_by: "ankit@dlogos.xyz" });
    // The status is in the WHERE, so a sweep that resolved it first wins.
    expect(write.eq).toEqual([
      ["id", POST_ID],
      ["status", "ambiguous"],
    ]);
    expect(JSON.parse(res._getData()).data).toEqual({ id: POST_ID, status: "sent", tweetId: TWEET_ID });
  });

  it("409s when the guarded update matched nothing, rather than reporting a save", async () => {
    // The row was `ambiguous` when it was read and something resolved it in
    // between; without the select this answered 200 and the admin believed a
    // paste had landed on a row that already carried another tweet's id.
    const { client, calls } = makeClient(ambiguous, []);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ tweetUrl: `https://x.com/x/status/${TWEET_ID}` });
    await done;

    expect(res._getStatusCode()).toBe(409);
    expect(JSON.parse(res._getData()).message).toBe("That post was already resolved. Reload.");
    expect(calls.find((c) => c.op === "update")).toBeDefined();
  });

  it("refuses anything that is not a link to a tweet, before reading the row", async () => {
    const { client } = makeClient(ambiguous);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ tweetUrl: "https://x.com/dlogosxyz" });
    await done;

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).message).toMatch(/link to a tweet/);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("refuses a post id that is not a uuid", async () => {
    const { client } = makeClient(ambiguous);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ tweetUrl: `https://x.com/x/status/${TWEET_ID}` }, "not-a-uuid");
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("404s a post that is no longer there", async () => {
    const { client, calls } = makeClient(null);
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ tweetUrl: `https://x.com/x/status/${TWEET_ID}` });
    await done;
    expect(res._getStatusCode()).toBe(404);
    expect(calls.some((c) => c.op === "update")).toBe(false);
  });

  it.each([
    ["sent", "That post already has its tweet."],
    ["failed", "Only a post whose outcome is unknown can be marked posted. This one is failed."],
    ["test_mode", "Only a post whose outcome is unknown can be marked posted. This one is test_mode."],
  ])("409s a %s post and says what it actually is", async (status, message) => {
    const { client, calls } = makeClient({ id: POST_ID, status, is_test: false });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ tweetUrl: `https://x.com/x/status/${TWEET_ID}` });
    await done;

    expect(res._getStatusCode()).toBe(409);
    expect(JSON.parse(res._getData()).message).toBe(message);
    expect(calls.some((c) => c.op === "update")).toBe(false);
  });

  /**
   * A row stuck in `posting` past ten minutes belongs to a process that is gone,
   * and the sweep's reap treats it as `ambiguous` for exactly that reason. Until
   * that reap runs (half-hourly, plus boot), an admin who can SEE the tweet had
   * no way to say so — the row was refused as "not ambiguous" while being, in
   * every sense that matters, the thing this route exists to resolve.
   */
  it("resolves a posting row that has been stranded past ten minutes", async () => {
    const { client, calls } = makeClient(posting(11));
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ tweetUrl: `https://x.com/dlogosxyz/status/${TWEET_ID}` });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const write = calls.find((c) => c.op === "update")!;
    expect(write.values).toEqual({ status: "sent", tweet_id: TWEET_ID, posted_by: "ankit@dlogos.xyz" });
    // The guard re-checks the status it READ, so a reap that moved this row to
    // `ambiguous` a second ago wins the race instead of being overwritten.
    expect(write.eq).toEqual([
      ["id", POST_ID],
      ["status", "posting"],
    ]);
    expect(JSON.parse(res._getData()).message).toBe("Marked as posted.");
  });

  it("409s a posting row that is still young, because the send may be in flight", async () => {
    const { client, calls } = makeClient(posting(2));
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ tweetUrl: `https://x.com/x/status/${TWEET_ID}` });
    await done;

    expect(res._getStatusCode()).toBe(409);
    expect(JSON.parse(res._getData()).message).toBe(
      "Only a post whose outcome is unknown can be marked posted. This one is posting.",
    );
    expect(calls.some((c) => c.op === "update")).toBe(false);
  });

  it("409s a posting row whose age cannot be read, rather than guessing it is stranded", async () => {
    const { client, calls } = makeClient({ id: POST_ID, status: "posting", is_test: false, created_at: null });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ tweetUrl: `https://x.com/x/status/${TWEET_ID}` });
    await done;

    expect(res._getStatusCode()).toBe(409);
    expect(calls.some((c) => c.op === "update")).toBe(false);
  });
});
