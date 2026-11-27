/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/batch-vote-status/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockCreateBackendSupabaseClient = createBackendSupabaseClient as jest.Mock;

/**
 * Contract test — `POST /api/v2/batch-vote-status` accepting profile-id
 * identifiers alongside x_handle, so X-less nominees (null x_handle) can be
 * checked for vote status too. Legacy handle-only payloads must keep the
 * exact historical response shape/keys.
 *
 * `include_counts` (the fan-dashboard board's public vote totals) is covered in
 * its own describe at the bottom.
 */
describe("POST /api/v2/batch-vote-status", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000001";
  const PODCAST_ID_2 = "00000000-0000-4000-8000-000000000002";
  const PROFILE_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID_2 = "10000000-0000-4000-8000-000000000002";

  /**
   * A Supabase double whose `from()` hands back a FRESH builder each call, the
   * way the real client does. That matters here rather than being tidiness: the
   * count reads run concurrently, so a shared builder would have them
   * overwriting each other's `.eq()` filters and answering the wrong pair.
   *
   * A builder answers whichever question it was asked. `select(cols, { count,
   * head })` resolves to a count and no rows; a plain `select(cols)` resolves to
   * the row set. Counts are looked up by the `podcast_id:identifier` key the
   * route filtered on, and a key with NO entry resolves as an error — which is
   * how "a count we could not read is omitted, never zeroed" gets tested.
   */
  function makeClient(
    result: { data: unknown[] | null; error: unknown },
    counts: Record<string, number> = {},
  ) {
    const selects = jest.fn();
    const eqs = jest.fn();
    const ins = jest.fn();
    const ors = jest.fn();

    const from = jest.fn(() => {
      const filters: Record<string, string> = {};
      let countMode = false;
      const builder: any = {
        select: (cols: string, opts?: { count?: string; head?: boolean }) => {
          selects(cols, opts);
          if (opts?.count) countMode = true;
          return builder;
        },
        eq: (column: string, value: string) => {
          eqs(column, value);
          filters[column] = value;
          return builder;
        },
        in: (column: string, values: unknown) => {
          ins(column, values);
          return builder;
        },
        or: (filter: string) => {
          ors(filter);
          return builder;
        },
        then: (resolve: any) => {
          if (!countMode) return Promise.resolve(result).then(resolve);
          const identifier =
            filters.x_handle?.toLowerCase().replace(/^@/, "") ?? filters.nominee_profile_id;
          const count = counts[`${filters.podcast_id}:${identifier}`];
          return Promise.resolve(
            count === undefined
              ? { count: null, error: { message: "count failed" } }
              : { count, error: null },
          ).then(resolve);
        },
      };
      return builder;
    });

    return { client: { from }, selects, eqs, ins, ors };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("legacy handle-only payload: returns statuses keyed by podcast_id:handle, byte-compatible with the old shape", async () => {
    const { client, ins, ors } = makeClient({
      data: [{ podcast_id: PODCAST_ID, x_handle: "@richardheart", nominee_profile_id: PROFILE_ID }],
      error: null,
    });
    mockCreateBackendSupabaseClient.mockReturnValue(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        email: "voter@example.com",
        nominations: [
          { podcast_id: PODCAST_ID, x_handle: "@richardheart" },
          { podcast_id: PODCAST_ID_2, x_handle: "someoneelse" },
        ],
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.statuses).toEqual({
      [`${PODCAST_ID}:richardheart`]: true,
      [`${PODCAST_ID_2}:someoneelse`]: false,
    });

    // Handle-only payload should filter via .in("x_handle", ...) not .or().
    expect(ins).toHaveBeenCalledWith("podcast_id", [PODCAST_ID, PODCAST_ID_2]);
    expect(ins).toHaveBeenCalledWith("x_handle", ["@richardheart", "@someoneelse"]);
    expect(ors).not.toHaveBeenCalled();
  });

  it("id-only payload: returns statuses keyed by podcast_id:nominee_profile_id", async () => {
    const { client, ins, ors } = makeClient({
      data: [{ podcast_id: PODCAST_ID, x_handle: null, nominee_profile_id: PROFILE_ID }],
      error: null,
    });
    mockCreateBackendSupabaseClient.mockReturnValue(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        email: "voter@example.com",
        nominations: [
          { podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID },
          { podcast_id: PODCAST_ID_2, nominee_profile_id: PROFILE_ID_2 },
        ],
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.statuses).toEqual({
      [`${PODCAST_ID}:${PROFILE_ID}`]: true,
      [`${PODCAST_ID_2}:${PROFILE_ID_2}`]: false,
    });

    expect(ins).toHaveBeenCalledWith("nominee_profile_id", [PROFILE_ID, PROFILE_ID_2]);
    expect(ors).not.toHaveBeenCalled();
  });

  it("mixed payload: handle items keyed by handle, id items keyed by profile id, uses .or()", async () => {
    const { client, ors } = makeClient({
      data: [
        { podcast_id: PODCAST_ID, x_handle: "@richardheart", nominee_profile_id: PROFILE_ID },
        { podcast_id: PODCAST_ID_2, x_handle: null, nominee_profile_id: PROFILE_ID_2 },
      ],
      error: null,
    });
    mockCreateBackendSupabaseClient.mockReturnValue(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        email: "voter@example.com",
        nominations: [
          { podcast_id: PODCAST_ID, x_handle: "@richardheart" },
          { podcast_id: PODCAST_ID_2, nominee_profile_id: PROFILE_ID_2 },
        ],
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.statuses).toEqual({
      [`${PODCAST_ID}:richardheart`]: true,
      [`${PODCAST_ID_2}:${PROFILE_ID_2}`]: true,
    });

    expect(ors).toHaveBeenCalledWith(
      `x_handle.in.(@richardheart),nominee_profile_id.in.(${PROFILE_ID_2})`
    );
  });

  it("400s when a nomination item has neither x_handle nor nominee_profile_id", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        email: "voter@example.com",
        nominations: [{ podcast_id: PODCAST_ID }],
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(mockCreateBackendSupabaseClient).not.toHaveBeenCalled();
  });

  it("handle wins the key when an item sends both identifiers", async () => {
    const { client } = makeClient({ data: [], error: null });
    mockCreateBackendSupabaseClient.mockReturnValue(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        email: "voter@example.com",
        nominations: [
          { podcast_id: PODCAST_ID, x_handle: "@richardheart", nominee_profile_id: PROFILE_ID },
        ],
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(Object.keys(body.data.statuses)).toEqual([`${PODCAST_ID}:richardheart`]);
  });

  /**
   * `signatures_count` — each nomination's PUBLIC vote total, added for the fan
   * dashboard's board (the card redesign's (f)-1: a board row whose nominee sits
   * outside its show's top 100 had no count to state at all). Every assertion
   * here exists because the alternative reading is something a card would print.
   */
  describe("include_counts", () => {
    const rows = {
      data: [{ podcast_id: PODCAST_ID, x_handle: null, nominee_profile_id: PROFILE_ID }],
      error: null,
    };

    it("is absent unless asked for, so existing callers get the payload they always got", async () => {
      const { client, selects } = makeClient(rows);
      mockCreateBackendSupabaseClient.mockReturnValue(client);

      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: "POST",
        body: {
          email: "voter@example.com",
          nominations: [{ podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID }],
        },
      });

      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(Object.keys(body.data)).toEqual(["statuses"]);
      // And no COUNT was issued: the cost is opt-in, not merely the field.
      expect(selects).toHaveBeenCalledTimes(1);
    });

    it("returns a total per pair, keyed exactly as statuses is", async () => {
      const { client } = makeClient(rows, {
        [`${PODCAST_ID}:${PROFILE_ID}`]: 1033,
        [`${PODCAST_ID_2}:${PROFILE_ID_2}`]: 7,
      });
      mockCreateBackendSupabaseClient.mockReturnValue(client);

      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: "POST",
        body: {
          email: "voter@example.com",
          include_counts: true,
          nominations: [
            { podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID },
            { podcast_id: PODCAST_ID_2, nominee_profile_id: PROFILE_ID_2 },
          ],
        },
      });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      const body = JSON.parse(res._getData());
      expect(body.data.signatures_count).toEqual({
        [`${PODCAST_ID}:${PROFILE_ID}`]: 1033,
        [`${PODCAST_ID_2}:${PROFILE_ID_2}`]: 7,
      });
      // Same keys as the vote statuses, so a client indexes one map by the other.
      expect(Object.keys(body.data.signatures_count).sort()).toEqual(
        Object.keys(body.data.statuses).sort(),
      );
    });

    it("counts by handle when the item sent one", async () => {
      const { client, eqs } = makeClient(rows, { [`${PODCAST_ID}:richardheart`]: 42 });
      mockCreateBackendSupabaseClient.mockReturnValue(client);

      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: "POST",
        body: {
          email: "voter@example.com",
          include_counts: true,
          nominations: [{ podcast_id: PODCAST_ID, x_handle: "richardheart" }],
        },
      });

      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(body.data.signatures_count).toEqual({ [`${PODCAST_ID}:richardheart`]: 42 });
      // Canonical @lowercase on the way to the column (a14), bare in the key.
      expect(eqs).toHaveBeenCalledWith("x_handle", "@richardheart");
    });

    it("OMITS a pair whose count failed rather than reporting it as zero", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      // PROFILE_ID_2 has no seeded count, so its query answers with an error.
      const { client } = makeClient(rows, { [`${PODCAST_ID}:${PROFILE_ID}`]: 12 });
      mockCreateBackendSupabaseClient.mockReturnValue(client);

      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: "POST",
        body: {
          email: "voter@example.com",
          include_counts: true,
          nominations: [
            { podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID },
            { podcast_id: PODCAST_ID_2, nominee_profile_id: PROFILE_ID_2 },
          ],
        },
      });

      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(body.data.signatures_count).toEqual({ [`${PODCAST_ID}:${PROFILE_ID}`]: 12 });
      expect(body.data.signatures_count).not.toHaveProperty(`${PODCAST_ID_2}:${PROFILE_ID_2}`);
      // The vote status is unaffected: a decoration must not cost the answer.
      expect(body.data.statuses[`${PODCAST_ID}:${PROFILE_ID}`]).toBe(true);
      expect(errorSpy).toHaveBeenCalledWith("Batch vote status count error:", { message: "count failed" });
      errorSpy.mockRestore();
    });

    it("counts a repeated pair once", async () => {
      const { client, selects } = makeClient(rows, { [`${PODCAST_ID}:${PROFILE_ID}`]: 5 });
      mockCreateBackendSupabaseClient.mockReturnValue(client);

      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: "POST",
        body: {
          email: "voter@example.com",
          include_counts: true,
          nominations: [
            { podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID },
            { podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID },
          ],
        },
      });

      await handler(req, res);

      const body = JSON.parse(res._getData());
      expect(body.data.signatures_count).toEqual({ [`${PODCAST_ID}:${PROFILE_ID}`]: 5 });
      // One row query plus ONE count query, not two.
      expect(selects).toHaveBeenCalledTimes(2);
    });
  });
});
