/** @jest-environment node */
import * as handlerRoute from "@/app/api/v2/nomination-shares/route";
import { createMocks } from "node-mocks-http";
import { RESEND_EVENTS } from "@/constants/resend";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn().mockResolvedValue({ success: true }),
}));

jest.mock("@/utils/authServer", () => ({
  getAllAuthUserProfileId: jest
    .fn()
    .mockRejectedValue(new Error("Auth error: no profile")),
}));

// Capture the last promise passed to runInBackground so tests can await it
let lastBackgroundPromise: Promise<unknown> = Promise.resolve();
jest.mock("@/services/opsRunner", () => ({
  submitSupporterEvent: jest.fn().mockResolvedValue({ jobId: "j", deduped: false }),
  runInBackground: (p: Promise<unknown>) => {
    lastBackgroundPromise = p;
    return p;
  },
}));

jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
}));

// Configurable per-test return for nomination_shares insert
let insertResult: { data: object | null; error: object | null } = {
  data: { id: "s1", podcast_id: "p1", x_handle: "@richardheart", sharer_id: null, platform: "x", created_at: "2026-06-26T00:00:00.000Z", updated_at: null },
  error: null,
};

const insert = jest
  .fn()
  .mockImplementation(() => ({
    select: () => ({
      single: () => insertResult,
    }),
  }));

// Configurable per-test return for profiles email lookup
let profileEmailResult: { data: { email: string } | null; error: null } = {
  data: { email: "S@x.com" },
  error: null,
};

// Configurable per-test return for podcasts name/slug lookup
let podcastNameSlugResult: { data: { name: string; slug: string } | null; error: null } = {
  data: { name: "Pod B", slug: "pod-b" },
  error: null,
};

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: () => ({
    from: (t: string) => {
      if (t === "podcasts") {
        return {
          select: (cols: string) => {
            if (cols === "id") {
              // Podcast existence check
              return {
                eq: () => ({
                  single: () => ({ data: { id: "p1" }, error: null }),
                }),
              };
            }
            // name/slug read for Resend event
            return {
              eq: () => ({
                maybeSingle: () => podcastNameSlugResult,
              }),
            };
          },
        };
      }
      if (t === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => profileEmailResult,
            }),
          }),
        };
      }
      // nomination_shares
      return { insert };
    },
  }),
}));

import { submitSupporterEvent } from "@/services/opsRunner";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockSubmit = submitSupporterEvent as jest.Mock;
const mockResolve = resolveNomineeIdentifier as jest.Mock;
const mockGetAuth = getAllAuthUserProfileId as jest.Mock;

beforeEach(() => {
  insert.mockClear();
  mockSubmit.mockClear();
  mockResolve.mockClear();
  lastBackgroundPromise = Promise.resolve();
  // Default: no auth
  mockGetAuth.mockRejectedValue(new Error("Auth error: no profile"));
  // Default insert: new row
  insertResult = {
    data: { id: "s1", podcast_id: "p1", x_handle: "@richardheart", sharer_id: null, platform: "x", created_at: "2026-06-26T00:00:00.000Z", updated_at: null },
    error: null,
  };
  profileEmailResult = { data: { email: "S@x.com" }, error: null };
  podcastNameSlugResult = { data: { name: "Pod B", slug: "pod-b" }, error: null };
});

// ── Existing tests ────────────────────────────────────────────────────────────

it("records an anonymous share via anon_id (no auth)", async () => {
  const { req, res } = createMocks({
    method: "POST",
    body: {
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@richardheart",
      platform: "x",
      anon_id: "anon-123",
    },
  });
  await handler(req as never, res as never);
  expect(res._getStatusCode()).toBe(201);
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({ anon_id: "anon-123", sharer_id: null, platform: "x" })
  );
});

it("rejects a share with no identity component", async () => {
  const { req, res } = createMocks({
    method: "POST",
    body: {
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@rh",
      platform: "x",
    },
  });
  await handler(req as never, res as never);
  expect(res._getStatusCode()).toBe(400);
});

// ── New Resend tests ──────────────────────────────────────────────────────────

it("fires campaign.shared for an authenticated sharer on a new insert", async () => {
  // Authenticated user
  mockGetAuth.mockResolvedValue("u1");
  mockResolve.mockResolvedValue({
    id: "prof-a",
    slug: "guest-a",
    first_name: "Guest",
    last_name: "A",
    x_handle: null,
    bio: null,
    image_url: null,
    profile_type: "reserved",
    node_type: "kol",
    x_follower_count: null,
  });
  profileEmailResult = { data: { email: "S@x.com" }, error: null };
  podcastNameSlugResult = { data: { name: "Pod B", slug: "pod-b" }, error: null };

  const { req, res } = createMocks({
    method: "POST",
    body: {
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@guesta",
      platform: "x",
    },
  });
  await handler(req as never, res as never);
  // Await the background promise so fireResend() fully settles before asserting
  await lastBackgroundPromise;

  expect(res._getStatusCode()).toBe(201);
  expect(mockSubmit).toHaveBeenCalledTimes(1);
  expect(mockSubmit).toHaveBeenCalledWith(
    expect.objectContaining({
      eventKey: RESEND_EVENTS.CAMPAIGN_SHARED,
      sourceId: "shared:s1",
      payload: expect.objectContaining({
        email: "s@x.com",
        userId: "u1",
        guest: expect.objectContaining({ slug: "guest-a" }),
        podcast: expect.objectContaining({ slug: "pod-b" }),
      }),
    })
  );
});

it("does NOT fire campaign.shared on a duplicate insert (23505)", async () => {
  mockGetAuth.mockResolvedValue("u1");
  // Simulate duplicate key violation
  insertResult = {
    data: null,
    error: { code: "23505", message: "duplicate key value violates unique constraint" },
  };

  const { req, res } = createMocks({
    method: "POST",
    body: {
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@guesta",
      platform: "x",
    },
  });
  await handler(req as never, res as never);

  expect(res._getStatusCode()).toBe(201);
  const body = JSON.parse(res._getData());
  expect(body.data.share).toBeNull();
  expect(mockSubmit).not.toHaveBeenCalled();
});

it("does NOT fire campaign.shared for an anon_id-only share (no email)", async () => {
  // Anonymous — no auth, no sharer_email, only anon_id
  mockGetAuth.mockRejectedValue(new Error("no auth"));

  const { req, res } = createMocks({
    method: "POST",
    body: {
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@guesta",
      platform: "x",
      anon_id: "anon-abc",
      // no sharer_email
    },
  });
  await handler(req as never, res as never);

  expect(res._getStatusCode()).toBe(201);
  expect(mockSubmit).not.toHaveBeenCalled();
});
