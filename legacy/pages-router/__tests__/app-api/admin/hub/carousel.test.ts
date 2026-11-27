import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/carousel/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
import { requireHubAccess } from "@/lib/api/adminGate";
const mockGate = requireHubAccess as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * `carousel_position` carries a PARTIAL UNIQUE index per entity, so the order of
 * the two passes is the whole contract: clear every position first, then set 1..n.
 * Setting first would collide with whatever still holds the position being moved
 * into, and the reorder would fail on exactly the cases people actually perform.
 */
describe("PUT /api/v2/admin/hub/carousel", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    op: "update";
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
    values: Record<string, unknown>;
  }

  /**
   * `existingSlots` is what the pre-flight read sees (a slot with no row cannot be
   * ordered); `matchedRows: 0` is the set pass matching nothing, i.e. the row went
   * away after the clear pass already ran.
   */
  function makeClient(
    opts: {
      error?: { message: string };
      existingSlots?: number[];
      matchedRows?: number;
      listError?: { message: string };
    } = {}
  ) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "update", eq: [], is: [], values: {} };
      const b: Record<string, unknown> = {
        select: (columns?: string) => {
          if (columns === "id") {
            const matched = opts.matchedRows ?? 1;
            return Promise.resolve({
              data: Array.from({ length: matched }, (_, i) => ({ id: `id-${i}` })),
              error: opts.error ?? null,
            });
          }
          return b;
        },
        order: () =>
          Promise.resolve(
            opts.listError
              ? { data: null, error: opts.listError }
              : { data: (opts.existingSlots ?? [1, 2, 4, 9]).map((slot) => ({ slot })), error: null }
          ),
        update: (values: Record<string, unknown>) => {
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
        then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) =>
          Promise.resolve({ data: null, error: opts.error ?? null }).then(ok, err),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(body: Record<string, unknown>, method: "PUT" | "POST" = "PUT") {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method,
      body,
      url: "/api/v2/admin/hub/carousel",
    });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, slots: [1] });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("400s a ref that does not match the kind", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", profileId: PROFILE_ID, slots: [1] });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "bad_request" });
  });

  it("400s a slot outside 1..9 with a message", async () => {
    const { client, calls } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, slots: [1, 42] });
    await done;
    expect(res._getStatusCode()).toBe(400);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "bad_request" });
    expect(typeof body.message).toBe("string");
    expect(calls).toHaveLength(0);
  });

  it("clears every position first, then sets 1..n in order", async () => {
    const { client, calls } = makeClient({ existingSlots: [1, 4, 9] });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({
      kind: "nomination",
      podcastId: PODCAST_ID,
      profileId: PROFILE_ID,
      slots: [4, 1, 9],
    });
    await done;

    expect(calls).toHaveLength(4);
    expect(calls[0].values).toEqual({ carousel_position: null });
    expect(calls[0].eq.some(([c]) => c === "slot")).toBe(false);
    expect(calls[1]).toMatchObject({ values: { carousel_position: 1 } });
    expect(calls[1].eq).toEqual(expect.arrayContaining([["slot", 4]]));
    expect(calls[2]).toMatchObject({ values: { carousel_position: 2 } });
    expect(calls[2].eq).toEqual(expect.arrayContaining([["slot", 1]]));
    expect(calls[3]).toMatchObject({ values: { carousel_position: 3 } });
    expect(calls[3].eq).toEqual(expect.arrayContaining([["slot", 9]]));

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData())).toMatchObject({
      success: true,
      message: "Carousel order saved.",
      data: { slots: [4, 1, 9] },
    });
  });

  it("an empty list empties the carousel — it is a real instruction, not a no-op", async () => {
    const { client, calls } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "speaker", profileId: PROFILE_ID, slots: [] });
    await done;

    expect(calls).toHaveLength(1);
    expect(calls[0].values).toEqual({ carousel_position: null });
    expect(calls[0].is).toEqual([["podcast_id", null]]);
    expect(res._getStatusCode()).toBe(200);
  });

  it("400s a slot with no image, naming it, without touching the carousel", async () => {
    const { client, calls } = makeClient({ existingSlots: [1, 2] });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, slots: [1, 7] });
    await done;

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData())).toMatchObject({
      success: false,
      error: "bad_request",
      message: "Slot 7 has no image yet.",
    });
    // Refused before the clear pass, so the order that was already saved stands.
    expect(calls.filter((c) => c.op === "update")).toHaveLength(0);
  });

  it("says the carousel MAY HAVE BEEN CLEARED when a set matches no row", async () => {
    // The clear already landed, so "did not save" would send an admin away from a
    // carousel that is now empty.
    const { client } = makeClient({ existingSlots: [3], matchedRows: 0 });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, slots: [3] });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "save_failed" });
    expect(body.message).toBe(
      "The carousel could not be saved and may have been cleared. Reload and set the order again."
    );
    spy.mockRestore();
  });

  it("does NOT claim the carousel may have been cleared when the pre-flight read failed", async () => {
    // Nothing was written, so the saved order still stands. The old message sent an
    // admin to rebuild a carousel that was never touched.
    const { client, calls } = makeClient({ listError: { message: "read failed" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, slots: [1] });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "save_failed" });
    expect(body.message).not.toMatch(/may have been cleared/i);
    expect(body.message).toMatch(/still saved|unchanged|stands/i);
    expect(calls.filter((c) => c.op === "update")).toHaveLength(0);
    spy.mockRestore();
  });

  it("500s a failed write with a user-facing message and no driver text", async () => {
    const { client } = makeClient({ error: { message: "duplicate key value violates unique constraint" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run({ kind: "podcast", podcastId: PODCAST_ID, slots: [2] });
    await done;

    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "save_failed" });
    expect(res._getData()).not.toContain("duplicate key");
    spy.mockRestore();
  });
});
