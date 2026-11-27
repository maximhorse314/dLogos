/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/metadata/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/utils/authServer", () => ({
  getAllAuthUserProfileId: jest.fn().mockResolvedValue("admin-profile-id"),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (message: string) => ({ success: false, error: message, data: null }),
}));
jest.mock("@/utils/utils", () => ({
  ...jest.requireActual("@/utils/utils"),
  isDLogosEmail: () => true, // Treat all auth as admin in tests
  // formatTwitterHandle is intentionally NOT mocked — the real implementation
  // returns the @-prefixed form for DB filters, while storage paths must use
  // the bare lowercase form. Mocking it would mask path-construction bugs.
}));

import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

interface MockSupabase {
  storage: {
    from: jest.Mock;
  };
  from: jest.Mock;
}

const mockNomineeProfile = {
  id: "profile-1",
  slug: "elonmusk-abc123",
  x_handle: "@elonmusk",
  first_name: "Elon",
  last_name: null,
  bio: null,
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
};

function buildSupabaseMock({
  previousCustomTitle,
  podcastSlug,
  upsertedRow,
  storageRemove,
}: {
  previousCustomTitle: string | null;
  podcastSlug: string;
  upsertedRow: Record<string, unknown>;
  storageRemove: jest.Mock;
}): MockSupabase {
  const fromImpl = (table: string) => {
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({ data: { email: "admin@dlogos.xyz" }, error: null }),
            maybeSingle: jest.fn().mockResolvedValue({ data: mockNomineeProfile, error: null }),
          }),
        }),
      };
    }
    if (table === "podcasts") {
      return {
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({ data: { slug: podcastSlug }, error: null }),
          }),
        }),
      };
    }
    if (table === "podcast_nomination_metadata") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: jest.fn().mockResolvedValue({
                data: previousCustomTitle === null ? null : { custom_title: previousCustomTitle },
                error: null,
              }),
            }),
          }),
        }),
        upsert: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: upsertedRow, error: null }),
          }),
        }),
      };
    }
    throw new Error(`Unexpected table: ${table}`);
  };

  return {
    storage: {
      from: jest.fn(() => ({ remove: storageRemove })),
    },
    from: jest.fn(fromImpl),
  };
}

describe("PUT /api/v2/podcasts/[id]/nominations/[xHandle]/metadata — custom_title change (no share-image sweep)", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000001";
  const X_HANDLE = "elonmusk";
  const SLUG = "lex-fridman";

  const baseUpsertedRow = {
    id: "metadata-id",
    podcast_id: PODCAST_ID,
    x_handle: X_HANDLE,
    why_this_matters: null,
    hook: null,
    custom_title: "New Title",
    sources: [],
    nomination_status: "accepted",
    status_url: null,
    status_note: null,
    page_config: null,
    created_at: "2026-04-29T00:00:00Z",
    updated_at: "2026-04-29T00:00:00Z",
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("saves a changed custom_title without sweeping storage (the cards' keys carry it)", async () => {
    const remove = jest.fn().mockResolvedValue({ data: [], error: null });
    const mock = buildSupabaseMock({
      previousCustomTitle: null,
      podcastSlug: SLUG,
      upsertedRow: baseUpsertedRow,
      storageRemove: remove,
    });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(mock);
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mock);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { custom_title: "New Title" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    // No sweep: the nomination cards' storage keys carry a revision of the heading they state,
    // so a new custom_title is a new key the next request draws (services/shareCards).
    expect(remove).not.toHaveBeenCalled();
  });

  it("saves a cleared custom_title without sweeping storage", async () => {
    const remove = jest.fn().mockResolvedValue({ data: [], error: null });
    const mock = buildSupabaseMock({
      previousCustomTitle: "Old Title",
      podcastSlug: SLUG,
      upsertedRow: { ...baseUpsertedRow, custom_title: null },
      storageRemove: remove,
    });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(mock);
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mock);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { custom_title: null },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });

  it("does NOT delete variants when custom_title is unchanged", async () => {
    const remove = jest.fn();
    const mock = buildSupabaseMock({
      previousCustomTitle: "Same Title",
      podcastSlug: SLUG,
      upsertedRow: { ...baseUpsertedRow, custom_title: "Same Title" },
      storageRemove: remove,
    });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(mock);
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mock);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { custom_title: "Same Title" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });

  it("does NOT delete variants when custom_title is not in the body", async () => {
    const remove = jest.fn();
    const mock = buildSupabaseMock({
      previousCustomTitle: "Existing Title",
      podcastSlug: SLUG,
      upsertedRow: baseUpsertedRow,
      storageRemove: remove,
    });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(mock);
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mock);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: X_HANDLE },
      body: { hook: "Some hook update, no title change" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(remove).not.toHaveBeenCalled();
  });
});
