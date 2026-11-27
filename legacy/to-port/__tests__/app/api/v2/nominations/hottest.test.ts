/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/nominations/hottest/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockCreateBackendServiceRoleClient = createBackendServiceRoleClient as jest.Mock;

/**
 * Contract test — updated for the profile-keyed redesign.
 *
 * `nominations/hottest` now aggregates `nomination_signatures` by
 * (nominee_profile_id, podcast_id) instead of (x_handle, podcast_id), so X-less
 * nominees (null x_handle, profile-only) get their own card instead of being
 * silently merged/dropped. Response rows gain `nominee_profile_id` (always set)
 * and `nominee.slug`; `x_handle` becomes nullable.
 */
describe("GET /api/v2/nominations/hottest", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000010";
  const PROFILE_ID_HANDLE = "profile-with-handle";
  const PROFILE_ID_NO_HANDLE = "profile-without-handle";

  function makeQueryBuilder(result: any) {
    const builder: any = {
      select: jest.fn(() => builder),
      order: jest.fn(() => builder),
      in: jest.fn(() => builder),
      or: jest.fn(() => builder),
      eq: jest.fn(() => builder),
      range: jest.fn(() => Promise.resolve(result)),
      then: (resolve: any) => Promise.resolve(result).then(resolve),
    };
    return builder;
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns a row with x_handle: null and nominee.slug set for an X-less nominee, and keeps handle rows unchanged in shape", async () => {
    const signatureRows = [
      {
        nominee_profile_id: PROFILE_ID_HANDLE,
        x_handle: "@alice",
        podcast_id: PODCAST_ID,
        created_at: "2026-06-01T00:00:00.000Z",
      },
      {
        nominee_profile_id: PROFILE_ID_NO_HANDLE,
        x_handle: null,
        podcast_id: PODCAST_ID,
        created_at: "2026-06-02T00:00:00.000Z",
      },
    ];

    const profileRows = [
      {
        id: PROFILE_ID_HANDLE,
        slug: "alice-handle",
        x_handle: "@alice",
        first_name: "Alice",
        last_name: "A",
        image_url: null,
        bio: null,
      },
      {
        id: PROFILE_ID_NO_HANDLE,
        slug: "bob-no-handle",
        x_handle: null,
        first_name: "Bob",
        last_name: "B",
        image_url: null,
        bio: null,
      },
    ];

    const podcastRows = [
      { id: PODCAST_ID, name: "Pod", slug: "pod", image_url: null },
    ];

    // First .range() call returns both signature rows; second call (next page)
    // returns an empty chunk so the pagination loop in the route terminates.
    let sigCallIdx = 0;
    const sigResults = [{ data: signatureRows, error: null }, { data: [], error: null }];

    mockCreateBackendServiceRoleClient.mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "nomination_signatures") {
          const builder: any = {
            select: jest.fn(() => builder),
            order: jest.fn(() => builder),
            range: jest.fn(() => Promise.resolve(sigResults[sigCallIdx++] ?? { data: [], error: null })),
          };
          return builder;
        }
        if (table === "profiles") return makeQueryBuilder({ data: profileRows, error: null });
        if (table === "podcasts") return makeQueryBuilder({ data: podcastRows, error: null });
        return makeQueryBuilder({ data: [], error: null });
      }),
    });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { sort_by: "new" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);

    const nominations = body.data.nominations;
    expect(nominations).toHaveLength(2);

    // sort_by=new orders by latest_signed_at desc, so the X-less nominee (later
    // created_at) comes first.
    const xLessRow = nominations.find((n: any) => n.nominee_profile_id === PROFILE_ID_NO_HANDLE);
    const handleRow = nominations.find((n: any) => n.nominee_profile_id === PROFILE_ID_HANDLE);

    expect(xLessRow).toBeDefined();
    expect(xLessRow.x_handle).toBeNull();
    expect(xLessRow.nominee).toMatchObject({
      id: PROFILE_ID_NO_HANDLE,
      slug: "bob-no-handle",
      x_handle: null,
    });

    expect(handleRow).toBeDefined();
    expect(handleRow.x_handle).toBe("@alice");
    expect(handleRow.nominee).toMatchObject({
      id: PROFILE_ID_HANDLE,
      slug: "alice-handle",
      x_handle: "@alice",
    });

    // Every row carries the new top-level identity field.
    for (const n of nominations) {
      expect(typeof n.nominee_profile_id).toBe("string");
    }
  });

  it("aggregates two signatures from the same X-less profile into a single card", async () => {
    const signatureRows = [
      {
        nominee_profile_id: PROFILE_ID_NO_HANDLE,
        x_handle: null,
        podcast_id: PODCAST_ID,
        created_at: "2026-06-01T00:00:00.000Z",
      },
      {
        nominee_profile_id: PROFILE_ID_NO_HANDLE,
        x_handle: null,
        podcast_id: PODCAST_ID,
        created_at: "2026-06-03T00:00:00.000Z",
      },
    ];

    let sigCallIdx = 0;
    const sigResults = [{ data: signatureRows, error: null }, { data: [], error: null }];

    mockCreateBackendServiceRoleClient.mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "nomination_signatures") {
          const builder: any = {
            select: jest.fn(() => builder),
            order: jest.fn(() => builder),
            range: jest.fn(() => Promise.resolve(sigResults[sigCallIdx++] ?? { data: [], error: null })),
          };
          return builder;
        }
        if (table === "profiles")
          return makeQueryBuilder({
            data: [
              {
                id: PROFILE_ID_NO_HANDLE,
                slug: "bob-no-handle",
                x_handle: null,
                first_name: "Bob",
                last_name: "B",
                image_url: null,
                bio: null,
              },
            ],
            error: null,
          });
        if (table === "podcasts") return makeQueryBuilder({ data: [], error: null });
        return makeQueryBuilder({ data: [], error: null });
      }),
    });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: {},
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    const nominations = body.data.nominations;

    // Two signatures on the same profile+podcast aggregate into one card, keyed
    // by nominee_profile_id (not x_handle, which is null for both rows).
    expect(nominations).toHaveLength(1);
    expect(nominations[0].nominee_profile_id).toBe(PROFILE_ID_NO_HANDLE);
    expect(nominations[0].signatures_count).toBe(2);
    expect(nominations[0].x_handle).toBeNull();
  });
});
