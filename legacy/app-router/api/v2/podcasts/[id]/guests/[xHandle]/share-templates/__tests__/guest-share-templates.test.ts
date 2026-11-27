/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/guests/[xHandle]/share-templates/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockServiceClient = createBackendServiceRoleClient as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route — anything under pages/
 * with a page extension ships as a ROUTE (g148).
 *
 * COMPAT CONTRACT. This route now reads `custom_share_templates`, but
 * `hooks/useNominationCustomShareTemplates.ts` and
 * `lib/share-templates/heroCarousel.ts` are unchanged, so the wire shape must
 * still be `{slot, image_url, width, height, hero_order}` in slot order with
 * `hero_order` carrying the new column's `carousel_position`. If that drifts the
 * hero carousel silently empties on every live nomination page.
 */
describe("GET /api/v2/podcasts/[id]/guests/[xHandle]/share-templates", () => {
  const PODCAST_ID = "20000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "10000000-0000-4000-8000-000000000009";

  interface Recorded {
    table: string;
    eq: Array<[string, unknown]>;
    order?: [string, unknown];
  }

  function makeClient(opts: {
    profile?: { id: string } | null;
    profileError?: unknown;
    rows?: unknown[];
    rowsError?: unknown;
  }) {
    const calls: Recorded[] = [];
    const from = jest.fn((table: string) => {
      const call: Recorded = { table, eq: [] };
      calls.push(call);
      const builder: any = {
        select: jest.fn(() => builder),
        eq: jest.fn((column: string, value: unknown) => {
          call.eq.push([column, value]);
          return builder;
        }),
        order: jest.fn(async (column: string, options: unknown) => {
          call.order = [column, options];
          return { data: opts.rows ?? [], error: opts.rowsError ?? null };
        }),
        maybeSingle: jest.fn(async () => ({
          data: opts.profile === undefined ? { id: PROFILE_ID } : opts.profile,
          error: opts.profileError ?? null,
        })),
      };
      return builder;
    });
    return { client: { from } as any, calls };
  }

  function run(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query,
    });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("returns the legacy row shape, mapping carousel_position onto hero_order", async () => {
    const { client } = makeClient({
      rows: [
        { slot: 1, image_url: "https://cdn/c1.jpg", width: 1200, height: 630, carousel_position: 2 },
        { slot: 4, image_url: "https://cdn/c4.jpg", width: null, height: null, carousel_position: null },
      ],
    });
    mockServiceClient.mockReturnValue(client);

    const { res, done } = run({ id: PODCAST_ID, xHandle: "saylor" });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data).toEqual([
      { slot: 1, image_url: "https://cdn/c1.jpg", width: 1200, height: 630, hero_order: 2 },
      { slot: 4, image_url: "https://cdn/c4.jpg", width: null, height: null, hero_order: null },
    ]);
    // No stray columns: the hook types exactly these five keys.
    expect(Object.keys(body.data[0]).sort()).toEqual(
      ["height", "hero_order", "image_url", "slot", "width"]
    );
  });

  it("reads custom_share_templates by resolved profile id, never by x_handle", async () => {
    const { client, calls } = makeClient({ rows: [] });
    mockServiceClient.mockReturnValue(client);

    const { done } = run({ id: PODCAST_ID, xHandle: "Saylor" });
    await done;

    // A bare segment is tried as a SLUG first — it is the canonical identity
    // every profile has (d10), and believing `x_handle` first let a junk row
    // whose handle IS a real nominee's slug answer for that nominee. The handle
    // pass (canonicalised to @lowercase, a14) runs only when the slug misses;
    // this mock answers every column, so the slug pass settles it.
    const profileCall = calls.find((c) => c.table === "profiles");
    expect(profileCall?.eq).toEqual([["slug", "saylor"]]);

    const templatesCall = calls.find((c) => c.table === "custom_share_templates");
    expect(templatesCall).toBeDefined();
    expect(templatesCall?.eq).toEqual(
      expect.arrayContaining([
        ["entity_type", "nomination"],
        ["podcast_id", PODCAST_ID],
        ["profile_id", PROFILE_ID],
      ])
    );
    expect(templatesCall?.eq.some(([column]) => column === "x_handle")).toBe(false);
    expect(templatesCall?.order).toEqual(["slot", { ascending: true }]);
  });

  it("uses the service-role client — the new table has no anon grant", async () => {
    const { client } = makeClient({ rows: [] });
    mockServiceClient.mockReturnValue(client);
    const { done } = run({ id: PODCAST_ID, xHandle: "saylor" });
    await done;
    expect(mockServiceClient).toHaveBeenCalled();
  });

  it("an unknown handle is an empty carousel, not an error", async () => {
    const { client, calls } = makeClient({ profile: null });
    mockServiceClient.mockReturnValue(client);

    const { res, done } = run({ id: PODCAST_ID, xHandle: "nobody" });
    await done;

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
    // And it never went looking for templates it could not key.
    expect(calls.some((c) => c.table === "custom_share_templates")).toBe(false);
  });

  it("500s on a read failure rather than pretending the carousel is empty", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ rows: [], rowsError: { message: "boom" } });
    mockServiceClient.mockReturnValue(client);

    const { res, done } = run({ id: PODCAST_ID, xHandle: "saylor" });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    // The driver text never crosses the network (CLAUDE.md).
    expect(JSON.stringify(body)).not.toContain("boom");
    expect(errorSpy).toHaveBeenCalledWith("[guests/share-templates] read failed:", { message: "boom" });
    errorSpy.mockRestore();
  });
});
