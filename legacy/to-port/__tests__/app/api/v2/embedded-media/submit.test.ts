/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import * as handlerRoute from "@/app/api/v2/embedded-media/submit/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

jest.mock("@/utils/authServer", () => ({
  getAllAuthUserProfileId: jest.fn(async () => null),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);
const mockCreate = createBackendServiceRoleClient as jest.Mock;

type CountResult = { count: number };

const mockProfile = {
  id: "profile-1",
  slug: "example-abc123",
  x_handle: "@example",
  first_name: "Example",
  last_name: null,
  bio: null,
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
};

function makeSupabase({
  podcastExists = true,
  countResults,
  insertResult = { data: { id: "media-1" }, error: null },
  captureInsert,
}: {
  podcastExists?: boolean;
  countResults: CountResult[];
  insertResult?: { data: any; error: any };
  captureInsert?: (row: any) => void;
}) {
  let countCallIdx = 0;
  return {
    from: jest.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: mockProfile, error: null }),
            }),
          }),
        };
      }
      if (table === "podcasts") {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve(
                podcastExists ? { data: { id: "p-1" }, error: null } : { data: null, error: null }
              ),
            }),
          }),
        };
      }
      // podcast_embedded_media
      const builder: any = {
        select: jest.fn(() => builder),
        eq: jest.fn(() => builder),
        insert: jest.fn((row: any) => {
          captureInsert?.(row);
          return {
            select: () => ({
              single: () => Promise.resolve(insertResult),
            }),
          };
        }),
        // Resolve count when await-ed (head:true / count:exact returns thenable)
        then: (resolve: any) => {
          const r = countResults[countCallIdx++] ?? { count: 0 };
          return Promise.resolve(r).then(resolve);
        },
      };
      return builder;
    }),
  };
}

describe("POST /api/v2/embedded-media/submit", () => {
  beforeEach(() => jest.clearAllMocks());

  it("inserts a podcast-only submission with show_on_podcast=true (defaults preserved)", async () => {
    let captured: any;
    mockCreate.mockReturnValue(
      makeSupabase({
        countResults: [{ count: 4 }],
        captureInsert: (r) => (captured = r),
      })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
      },
    });

    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(201);
    expect(captured.show_on_podcast).toBe(true);
    expect(captured.show_on_speaker).toBe(false);
    expect(captured.show_on_nomination).toBe(false);
    expect(captured.x_handle).toBeNull();
    expect(captured.order).toBe(4);
  });

  it("inserts a nomination submission with all three show_on flags + speaker_x_handle", async () => {
    let captured: any;
    mockCreate.mockReturnValue(
      makeSupabase({
        countResults: [{ count: 2 }], // nomination scope count
        captureInsert: (r) => (captured = r),
      })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
        speaker_x_handle: "@example",
        show_on_podcast: true,
        show_on_speaker: true,
        show_on_nomination: true,
      },
    });

    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(201);
    expect(captured.show_on_podcast).toBe(true);
    expect(captured.show_on_speaker).toBe(true);
    expect(captured.show_on_nomination).toBe(true);
    expect(captured.x_handle).toBe("@example");
    expect(captured.order).toBe(2);
  });

  it("rejects show_on_nomination=true without speaker_x_handle", async () => {
    mockCreate.mockReturnValue(
      makeSupabase({ countResults: [{ count: 0 }] })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
        show_on_nomination: true,
      },
    });

    await handler(req as any, res as any);

    expect(res._getStatusCode()).toBe(400);
    const body = JSON.parse(res._getData());
    expect(body.error).toMatch(/speaker_x_handle/i);
  });

  it("returns 404 when podcast not found", async () => {
    mockCreate.mockReturnValue(
      makeSupabase({ podcastExists: false, countResults: [{ count: 0 }] })
    );

    const { req, res } = createMocks({
      method: "POST",
      body: {
        podcast_id: "00000000-0000-4000-8000-000000000001",
        asset_url: "https://x.com/example/status/1",
      },
    });

    await handler(req as any, res as any);
    expect(res._getStatusCode()).toBe(404);
  });
});
