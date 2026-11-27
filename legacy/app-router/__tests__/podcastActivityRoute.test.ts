/** @jest-environment node */
/**
 * /api/v2/podcasts/[id]/activity — speaker_profile_id scoping.
 * The route must forward profile-id scoping to the assembler (X-less guests
 * have no handle to scope by) and reject malformed ids.
 */
import { createMocks } from "node-mocks-http";

jest.mock("@/lib/podcast/assembleActivity", () => ({
  assemblePodcastActivity: jest.fn(async () => []),
}));
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(() => ({})),
}));

import * as handlerRoute from "@/app/api/v2/podcasts/[id]/activity/route";
import { assemblePodcastActivity } from "@/lib/podcast/assembleActivity";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockAssemble = assemblePodcastActivity as jest.MockedFunction<
  typeof assemblePodcastActivity
>;

const PODCAST_ID = "86c4b792-4854-4d68-9ca0-6d38c922d450";
const PROFILE_ID = "dabafc60-9e00-4303-9e01-365a8252e0a6";

beforeEach(() => jest.clearAllMocks());

describe("GET /api/v2/podcasts/[id]/activity", () => {
  it("passes speaker_profile_id through to the assembler", async () => {
    const { req, res } = createMocks({
      method: "GET",
      query: { id: PODCAST_ID, speaker_profile_id: PROFILE_ID, limit: "50" },
    });
    await handler(req as never, res as never);
    expect(res._getStatusCode()).toBe(200);
    expect(mockAssemble).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ podcastId: PODCAST_ID, speakerProfileId: PROFILE_ID }),
    );
  });

  it("rejects a malformed speaker_profile_id with 400", async () => {
    const { req, res } = createMocks({
      method: "GET",
      query: { id: PODCAST_ID, speaker_profile_id: "not-a-uuid" },
    });
    await handler(req as never, res as never);
    expect(res._getStatusCode()).toBe(400);
    expect(mockAssemble).not.toHaveBeenCalled();
  });

  it("keeps handle scoping working without a profile id", async () => {
    const { req, res } = createMocks({
      method: "GET",
      query: { id: PODCAST_ID, speaker_x_handle: "saylor" },
    });
    await handler(req as never, res as never);
    expect(res._getStatusCode()).toBe(200);
    expect(mockAssemble).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ podcastId: PODCAST_ID, speakerXHandle: "saylor" }),
    );
  });
});
