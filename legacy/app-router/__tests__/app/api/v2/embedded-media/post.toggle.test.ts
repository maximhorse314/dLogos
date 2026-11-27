/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/embedded-media/route";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1" })
  ),
}));

jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(),
}));

import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const insertMock = jest.fn();
const adminSupabase = {
  from: jest.fn((table: string) => {
    if (table === "podcasts") {
      return {
        select: () => ({
          eq: () => ({ single: () => Promise.resolve({ data: { id: "p1" }, error: null }) }),
        }),
      };
    }
    if (table === "podcast_embedded_media") {
      return {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        insert: (row: any) => {
          insertMock(row);
          return {
            select: () => ({ single: () => Promise.resolve({ data: { id: "m1", ...row }, error: null }) }),
          };
        },
      };
    }
    return {};
  }),
};

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => adminSupabase),
  createBackendServiceRoleClient: jest.fn(() => adminSupabase),
  getBackendSupabaseUser: jest.fn(() => Promise.resolve({ email: "admin@dlogos.xyz" })),
}));

jest.mock("jsonwebtoken", () => ({
  verify: jest.fn(),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
  formatTwitterHandle: jest.fn((val: string) => val),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

function call(body: any) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    body,
  });
  return handler(req, res).then(() => res);
}

it("writes seeder id when toggle is true", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  await call({
    podcast_id: "11111111-1111-1111-1111-111111111111",
    asset_url: "https://x.com/a/status/1",
    post_as_dlogos: true,
  });
  expect(insertMock.mock.calls[0][0].creator_id).toBe("seeder-id");
  expect(insertMock.mock.calls[0][0].approver_id).toBe("seeder-id");
});

it("writes admin profile id when toggle is false", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("admin-profile-id");
  await call({
    podcast_id: "11111111-1111-1111-1111-111111111111",
    asset_url: "https://x.com/a/status/1",
    post_as_dlogos: false,
  });
  expect(insertMock.mock.calls[0][0].creator_id).toBe("admin-profile-id");
  expect(insertMock.mock.calls[0][0].approver_id).toBe("admin-profile-id");
});

it("preserves null creator_id when toggle is omitted (legacy)", async () => {
  await call({
    podcast_id: "11111111-1111-1111-1111-111111111111",
    asset_url: "https://x.com/a/status/1",
  });
  expect(insertMock.mock.calls[0][0].creator_id).toBeNull();
  expect(insertMock.mock.calls[0][0].approver_id).toBeNull();
  expect(resolveAuthorId).not.toHaveBeenCalled();
});
