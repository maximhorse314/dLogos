import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/me";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
}));

const single = jest.fn();
const eq = jest.fn(() => ({ single }));
const select = jest.fn(() => ({ eq }));
const from = jest.fn(() => ({ select }));

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => ({ from })),
}));

jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1", email: "admin@dlogos.xyz" })
  ),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

it("returns the admin profile fields", async () => {
  single.mockResolvedValue({
    data: {
      id: "admin-id",
      first_name: "Ada",
      last_name: "Lovelace",
      x_handle: "@ada",
      image_url: "https://example.com/ada.png",
      email: "admin@dlogos.xyz",
    },
    error: null,
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
  await handler(req, res);

  expect(res._getStatusCode()).toBe(200);
  const body = JSON.parse(res._getData());
  expect(body.success).toBe(true);
  expect(body.data).toEqual({
    id: "admin-id",
    first_name: "Ada",
    last_name: "Lovelace",
    x_handle: "@ada",
    image_url: "https://example.com/ada.png",
  });
});

it("returns 403 for non-dlogos email", async () => {
  const { isDLogosEmail } = require("@/utils/utils");
  (isDLogosEmail as jest.Mock).mockReturnValue(false);
  single.mockResolvedValue({
    data: {
      id: "u-id",
      first_name: "X",
      last_name: "Y",
      x_handle: "@xy",
      image_url: null,
      email: "user@example.com",
    },
    error: null,
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
  await handler(req, res);

  expect(res._getStatusCode()).toBe(403);
});
