import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/hub/notes";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
import { requireHubAccess } from "@/lib/api/adminGate";
const mockGate = requireHubAccess as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The load-bearing rule: the author comes from the GATE, never from the body. The
 * table is append-only, so an attributed note cannot be corrected afterwards — a
 * body-supplied author would be a permanent, unfixable lie about who said it.
 */
describe("/api/v2/admin/hub/notes", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    op: "select" | "insert";
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
    order?: [string, unknown];
    limit?: number;
    values?: Record<string, unknown>;
  }

  function makeClient(opts: { rows?: unknown[]; inserted?: unknown; error?: { message: string } } = {}) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "select", eq: [], is: [] };
      const b: Record<string, unknown> = {
        select: () => {
          if (rec.op === "select") calls.push(rec);
          return b;
        },
        insert: (values: Record<string, unknown>) => {
          rec.op = "insert";
          rec.values = values;
          calls.push(rec);
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        is: (c: string, v: unknown) => {
          rec.is.push([c, v]);
          return b;
        },
        order: (c: string, o: unknown) => {
          rec.order = [c, o];
          return b;
        },
        limit: (n: number) => {
          rec.limit = n;
          return Promise.resolve({ data: opts.rows ?? [], error: opts.error ?? null });
        },
        single: async () => ({ data: opts.inserted ?? null, error: opts.error ?? null }),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(method: "GET" | "POST", init: { query?: Record<string, string>; body?: Record<string, unknown> }) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method,
      query: init.query ?? {},
      body: init.body,
      url: "/api/v2/admin/hub/notes",
    });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST_ID } });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("GET reads newest-first, capped, scoped with .is on the NULL ref", async () => {
    const { client, calls } = makeClient({
      rows: [
        { id: "n1", body: "Second", author_email: "a@dlogos.xyz", created_at: "2026-08-10T00:00:00.000Z" },
        { id: "n2", body: "First", author_email: "b@dlogos.xyz", created_at: "2026-08-01T00:00:00.000Z" },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run("GET", { query: { kind: "podcast", podcast: PODCAST_ID } });
    await done;

    expect(calls[0].table).toBe("admin_entity_notes");
    expect(calls[0].eq).toEqual(
      expect.arrayContaining([["entity_type", "podcast"], ["podcast_id", PODCAST_ID]])
    );
    expect(calls[0].is).toEqual([["profile_id", null]]);
    expect(calls[0].order).toEqual(["created_at", { ascending: false }]);
    expect(calls[0].limit).toBe(200);

    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data).toEqual([
      { id: "n1", body: "Second", authorEmail: "a@dlogos.xyz", createdAt: "2026-08-10T00:00:00.000Z" },
      { id: "n2", body: "First", authorEmail: "b@dlogos.xyz", createdAt: "2026-08-01T00:00:00.000Z" },
    ]);
  });

  it("POST attributes the note to the GATE, never to the body", async () => {
    const { client, calls } = makeClient({
      inserted: {
        id: "n9",
        body: "Reached out to the host.",
        author_email: "ankit@dlogos.xyz",
        created_at: "2026-08-18T00:00:00.000Z",
      },
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run("POST", {
      body: {
        kind: "nomination",
        podcastId: PODCAST_ID,
        profileId: PROFILE_ID,
        body: "  Reached out to the host.  ",
        author_email: "someone-else@evil.test",
        authorEmail: "someone-else@evil.test",
      },
    });
    await done;

    const insert = calls.find((c) => c.op === "insert");
    expect(insert?.values).toEqual({
      entity_type: "nomination",
      podcast_id: PODCAST_ID,
      profile_id: PROFILE_ID,
      body: "Reached out to the host.",
      author_email: "ankit@dlogos.xyz",
      author_profile_id: null,
    });
    expect(res._getStatusCode()).toBe(201);
    const payload = JSON.parse(res._getData());
    expect(payload).toMatchObject({ success: true, message: "Note added." });
    expect(payload.data).toEqual({
      id: "n9",
      body: "Reached out to the host.",
      authorEmail: "ankit@dlogos.xyz",
      createdAt: "2026-08-18T00:00:00.000Z",
    });
  });

  it("400s an empty note body with a message", async () => {
    const { client } = makeClient({});
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run("POST", {
      body: { kind: "podcast", podcastId: PODCAST_ID, body: "   " },
    });
    await done;

    expect(res._getStatusCode()).toBe(400);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "bad_request" });
    expect(typeof body.message).toBe("string");
  });

  it("500s a failed insert with a user-facing message and no driver text", async () => {
    const { client } = makeClient({ error: { message: "null value in column \"body\"" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run("POST", {
      body: { kind: "speaker", profileId: PROFILE_ID, body: "A note." },
    });
    await done;

    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "save_failed" });
    expect(res._getData()).not.toContain("null value in column");
    spy.mockRestore();
  });
});
