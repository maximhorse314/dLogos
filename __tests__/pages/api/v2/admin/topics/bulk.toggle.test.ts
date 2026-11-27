import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/topics/bulk";

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/utils", () => ({
  isDLogosEmail: jest.fn(() => true),
  isValidTwitterHandle: jest.fn((val: string) => typeof val === "string" && val.startsWith("@")),
  formatTwitterHandle: jest.fn((val: string) => (val ? val.replace(/^@/, "@").toLowerCase() : val)),
}));

jest.mock("@/utils/authServer", () => ({
  getAllAuthUserProfileId: jest.fn(() => Promise.resolve("admin-profile-id")),
  getDeepAuthUserIds: jest.fn(() =>
    Promise.resolve({ supabaseUserId: "auth-uid-1", email: "admin@dlogos.xyz" })
  ),
}));

jest.mock("@/services/apify", () => ({
  ApifyService: jest.fn().mockImplementation(() => ({})),
}));

const getOrCreateProfileMock = jest.fn();
jest.mock("@/admin-legacy/utils/profileResolver", () => ({
  getOrCreateProfile: (...args: any[]) => getOrCreateProfileMock(...args),
}));

jest.mock("@/utils/topicClassifier", () => ({
  classifyTopicType: jest.fn(() => Promise.resolve("question")),
}));

const userClient = {
  from: jest.fn(() => ({
    select: () => ({
      eq: () => ({
        single: () =>
          Promise.resolve({ data: { email: "admin@dlogos.xyz" }, error: null }),
      }),
    }),
  })),
};

const insertedRows: any[] = [];
const serviceClient = {
  from: jest.fn((table: string) => {
    if (table === "topics") {
      return {
        insert: (row: any) => {
          insertedRows.push(row);
          return {
            select: () => ({
              single: () => Promise.resolve({ data: { id: "topic-1", ...row }, error: null }),
            }),
          };
        },
      };
    }
    if (table === "podcast_nomination_votes") {
      return {
        select: () => ({
          eq: () => ({
            ilike: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: () => Promise.resolve({ data: { id: "nom-1" } }),
                }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === "topic_votes") {
      return { insert: jest.fn(() => Promise.resolve({})) };
    }
    return { select: jest.fn() };
  }),
};

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => userClient),
  createBackendServiceRoleClient: jest.fn(() => serviceClient),
}));

jest.mock("@/admin-legacy/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(),
}));

import { resolveAuthorId } from "@/admin-legacy/utils/admin/resolveAuthorId";

beforeEach(() => {
  jest.clearAllMocks();
  insertedRows.length = 0;
});

function call(body: any) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    body,
  });
  return handler(req, res).then(() => res);
}

it("uses seeder id as fallback when toggle is true", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  await call({
    post_as_dlogos: true,
    topics: [{ podcast_id: "11111111-1111-1111-1111-111111111111", speaker_x_handle: "@guest", title: "Test topic?" }],
  });
  expect(insertedRows[0].creator_id).toBe("seeder-id");
});

it("uses admin profile id as fallback when toggle is false", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("admin-profile-id");
  await call({
    post_as_dlogos: false,
    topics: [{ podcast_id: "11111111-1111-1111-1111-111111111111", speaker_x_handle: "@guest", title: "Test topic?" }],
  });
  expect(insertedRows[0].creator_id).toBe("admin-profile-id");
});

it("defaults to seeder id when toggle is omitted", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  await call({
    topics: [{ podcast_id: "11111111-1111-1111-1111-111111111111", speaker_x_handle: "@guest", title: "Test topic?" }],
  });
  expect(insertedRows[0].creator_id).toBe("seeder-id");
});

it("asked_by row uses asked_by user regardless of toggle", async () => {
  (resolveAuthorId as jest.Mock).mockResolvedValue("seeder-id");
  getOrCreateProfileMock.mockResolvedValue({ handle: "@elonmusk", id: "elon-id" });
  await call({
    post_as_dlogos: true,
    topics: [
      {
        podcast_id: "11111111-1111-1111-1111-111111111111",
        speaker_x_handle: "@guest",
        title: "Test topic?",
        asked_by: "@elonmusk",
      },
    ],
  });
  expect(insertedRows[0].creator_id).toBe("elon-id");
});
