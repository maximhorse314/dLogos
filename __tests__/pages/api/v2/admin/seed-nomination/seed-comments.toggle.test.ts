import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/seed-nomination/seed-comments";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1", email: "admin@dlogos.xyz" })
  ),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
  formatTwitterHandle: jest.fn((h: string) => `@${h.replace(/^@/, "")}`),
}));

jest.mock("@/admin-legacy/utils/seedNomination/idempotency", () => ({
  countAiSeededRows: jest.fn(() => Promise.resolve(0)),
  purgeAiSeededRows: jest.fn(),
}));

jest.mock("@/admin-legacy/utils/seedNomination/seeder", () => ({
  getSeederProfileId: jest.fn(() => Promise.resolve("seeder-id")),
}));

// Stub user-client to return an existing pinned topic so getOrCreatePinnedTopic
// short-circuits and the test focuses purely on comment inserts.
const userClientFromMock = jest.fn((table: string) => {
  if (table === "topics") {
    return {
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                limit: () => Promise.resolve({ data: [{ id: "pinned-topic-id" }], error: null }),
              }),
            }),
          }),
        }),
      }),
    };
  }
  return {
    select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: null, error: null }) }) }),
  };
});

const mockProfile = {
  id: "profile-1",
  slug: "guest-abc123",
  x_handle: "@guest",
  first_name: "Guest",
  last_name: null,
  bio: null,
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
};

const insertMock = jest.fn();
const fromServiceMock = jest.fn((table: string) => {
  if (table === "profiles") {
    return {
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: mockProfile, error: null }),
        }),
      }),
    };
  }
  return {
    insert: (...args: any[]) => {
      insertMock(...args);
      return { select: () => ({ data: [{ id: "row-1" }], error: null }) };
    },
    upsert: (...args: any[]) => {
      insertMock(...args);
      return { select: () => ({ data: [{ id: "row-1" }], error: null }) };
    },
  };
});

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => ({ from: userClientFromMock })),
  createBackendServiceRoleClient: jest.fn(() => ({ from: fromServiceMock })),
}));

jest.mock("@/admin-legacy/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(),
}));

import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";

describe("POST /api/v2/admin/seed-nomination/seed-comments toggle", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    insertMock.mockClear();
  });

  function callApply(postAsDlogos: boolean | undefined) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        podcast_id: "11111111-1111-1111-1111-111111111111",
        x_handle: "@guest",
        mode: "apply",
        rows: [
          { role: "case_maker", content: "This guest would bring unique insight to the show." },
        ],
        ...(postAsDlogos !== undefined ? { post_as_dlogos: postAsDlogos } : {}),
      },
    });
    return handler(req, res).then(() => res);
  }

  it("uses seeder id when toggle is true", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
    await callApply(true);
    expect(resolveAuthorId).toHaveBeenCalledWith(expect.anything(), true, "auth-uid-1");
    const inserted = insertMock.mock.calls[0][0];
    const firstRow = Array.isArray(inserted) ? inserted[0] : inserted;
    expect(firstRow.author_id).toBe("seeder-id");
  });

  it("uses admin profile id when toggle is false", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("admin-profile-id");
    await callApply(false);
    expect(resolveAuthorId).toHaveBeenCalledWith(expect.anything(), false, "auth-uid-1");
    const inserted = insertMock.mock.calls[0][0];
    const firstRow = Array.isArray(inserted) ? inserted[0] : inserted;
    expect(firstRow.author_id).toBe("admin-profile-id");
  });

  it("defaults to seeder id when toggle is omitted", async () => {
    (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
    await callApply(undefined);
    expect(resolveAuthorId).toHaveBeenCalledWith(expect.anything(), undefined, "auth-uid-1");
    const inserted = insertMock.mock.calls[0][0];
    const firstRow = Array.isArray(inserted) ? inserted[0] : inserted;
    expect(firstRow.author_id).toBe("seeder-id");
  });
});
