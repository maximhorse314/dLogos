/** @jest-environment node */
import { callRoute, type RouteModule } from "@/__tests__/helpers/apiRoute";
import { AppError } from "@/lib/errors";

jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const getMediaStatus = jest.fn();
jest.mock("@/services/media", () => ({ getMediaStatus: (...a: unknown[]) => getMediaStatus(...a) }));

import * as route from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/videos/[videoId]/status/route";

const PODCAST = "00000000-0000-4000-8000-0000000000a1";
const VIDEO = "00000000-0000-4000-8000-0000000000b1";
let ipSeq = 0;
const get = (params: { id: string; xHandle: string; videoId: string }) =>
  callRoute(route as unknown as RouteModule, {
    method: "GET",
    path: `/api/v2/podcasts/${params.id}/nominations/${params.xHandle}/videos/${params.videoId}/status`,
    params,
    headers: { "x-forwarded-for": `10.71.0.${++ipSeq}`, origin: "https://podcastshaper.com" },
  });

beforeEach(() => getMediaStatus.mockReset());

describe("the take's status poll (kept GET over services/media getMediaStatus)", () => {
  it("answers the status in the route's own shape, the nominee named by slug", async () => {
    getMediaStatus.mockResolvedValue({ status: "ready", playbackId: "pb_1", moderationStatus: "approved" });
    const res = await get({ id: PODCAST, xHandle: "nora-quinn-1a2b3c", videoId: VIDEO });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ success: true, error: null, data: { status: "ready", playback_id: "pb_1", moderation_status: "approved" } });
    expect(getMediaStatus).toHaveBeenCalledWith("db", { pair: { podcastId: PODCAST, nominee: "nora-quinn-1a2b3c" }, videoId: VIDEO });
  });

  it("answers an unknown video with 404", async () => {
    getMediaStatus.mockRejectedValue(new AppError("not_found", { details: { reason: "video" } }));
    const res = await get({ id: PODCAST, xHandle: "nora-quinn-1a2b3c", videoId: VIDEO });
    expect(res.status).toBe(404);
    expect(JSON.parse(res.body)).toEqual({ success: false, data: null, error: "not_found", message: "Video not found" });
  });

  it("refuses bad ids with 400 before reading anything", async () => {
    const res = await get({ id: "not-a-uuid", xHandle: "nora", videoId: VIDEO });
    expect(res.status).toBe(400);
    expect(getMediaStatus).not.toHaveBeenCalled();
  });
});
