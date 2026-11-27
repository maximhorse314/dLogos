/** @jest-environment node */
// apiSecurity instantiates a Supabase client at module load — stub it out and
// have the public-read gate pass so the handler body runs.
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn().mockResolvedValue({ success: true }),
}));
const mockEsClient = { fake: "es" };
const mockSupabase = { fake: "supabase" };
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => mockSupabase }));
jest.mock("@/services/elasticsearchClient", () => ({ getElasticsearchClient: () => mockEsClient }));
jest.mock("@/services/elasticsearchService", () => ({
  searchSpeakers: jest.fn(),
  searchPodcasts: jest.fn(),
}));
jest.mock("@/services/nominationSearchService", () => ({
  getNominationsForSpeakerHandle: jest.fn(),
  getNominationsForSpeakerProfileId: jest.fn(),
  getNominationsForPodcastId: jest.fn(),
}));
let mockHidden: { podcastId: string; podcastSlug: string; nomineeProfileId: string; nomineeSlug: string; xHandle: string }[] = [];
jest.mock("@/app/_shared/lib/hiddenNominations", () => ({
  ...jest.requireActual("@/app/_shared/lib/hiddenNominations"),
  loadHiddenNominations: async () => mockHidden,
}));

import { createMocks } from "node-mocks-http";
import * as handlerRoute from "@/app/api/v2/search/nominations/route";
import { searchPodcasts, searchSpeakers } from "@/services/elasticsearchService";
import {
  getNominationsForPodcastId,
  getNominationsForSpeakerHandle,
  getNominationsForSpeakerProfileId,
} from "@/services/nominationSearchService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const searchSpeakersMock = searchSpeakers as jest.Mock;
const searchPodcastsMock = searchPodcasts as jest.Mock;
const byHandleMock = getNominationsForSpeakerHandle as jest.Mock;
const byProfileIdMock = getNominationsForSpeakerProfileId as jest.Mock;
const byPodcastMock = getNominationsForPodcastId as jest.Mock;

const JAMIE_NOMINATION = {
  id: "pod-tucker:jlc-id",
  title: "Get Jamie Lee Curtis on The Tucker Carlson Show",
  href: "/podcasts/the-tucker-carlson-show/guests/jamie-lee-curtis-d23bfd",
  podcast_id: "pod-tucker",
  podcast_name: "The Tucker Carlson Show",
  podcast_slug: "the-tucker-carlson-show",
  podcast_image_url: null,
  x_handle: null,
  speaker_name: "Jamie Lee Curtis",
  speaker_image_url: null,
  signatures_count: 1,
  first_signed_at: "2026-07-21T21:30:40Z",
  latest_signed_at: "2026-07-21T21:30:40Z",
  source: "speaker",
};

beforeEach(() => {
  jest.clearAllMocks();
  mockHidden = [];
  searchSpeakersMock.mockResolvedValue({ speakers: [] });
  searchPodcastsMock.mockResolvedValue({ podcasts: [] });
  byHandleMock.mockResolvedValue([]);
  byProfileIdMock.mockResolvedValue([]);
  byPodcastMock.mockResolvedValue([]);
});

describe("GET /api/v2/search/nominations", () => {
  it("surfaces an X-less top speaker's nominations via the profile-id path", async () => {
    searchSpeakersMock.mockResolvedValue({
      speakers: [{ id: "jlc-id", x_handle: null, first_name: "Jamie", last_name: "Lee Curtis" }],
    });
    byProfileIdMock.mockResolvedValue([JAMIE_NOMINATION]);

    const { req, res } = createMocks({ method: "GET", query: { q: "jamie lee curtis" } });
    await handler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.nominations).toHaveLength(1);
    expect(body.data.nominations[0].href).toBe(JAMIE_NOMINATION.href);
    expect(byProfileIdMock).toHaveBeenCalledWith(mockSupabase, "jlc-id", expect.any(Number));
    expect(searchSpeakersMock).toHaveBeenCalledWith(mockEsClient, "jamie lee curtis", expect.any(Object));
    expect(searchPodcastsMock).toHaveBeenCalledWith(mockEsClient, mockSupabase, "jamie lee curtis", expect.any(Object));
    expect(byHandleMock).not.toHaveBeenCalled();
  });

  it("falls back to the handle path when the ES doc predates profile ids", async () => {
    searchSpeakersMock.mockResolvedValue({
      speakers: [{ x_handle: "@bob", first_name: "Bob", last_name: "Jones" }],
    });

    const { req, res } = createMocks({ method: "GET", query: { q: "bob jones" } });
    await handler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    expect(byHandleMock).toHaveBeenCalledWith(mockSupabase, "@bob", expect.any(Number));
    expect(byProfileIdMock).not.toHaveBeenCalled();
  });

  it("never returns a hidden nomination", async () => {
    mockHidden = [{ podcastId: "pod-tucker", podcastSlug: "the-tucker-carlson-show", nomineeProfileId: "jlc-id", nomineeSlug: "jamie-lee-curtis-d23bfd", xHandle: "" }];
    searchSpeakersMock.mockResolvedValue({ speakers: [{ id: "jlc-id", x_handle: null, first_name: "Jamie", last_name: "Lee Curtis" }] });
    byProfileIdMock.mockResolvedValue([{ ...JAMIE_NOMINATION, speaker_slug: "jamie-lee-curtis-d23bfd" }]);

    const { req, res } = createMocks({ method: "GET", query: { q: "jamie lee curtis" } });
    await handler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.nominations).toEqual([]);
  });

  it("returns an empty page when nothing matches", async () => {
    const { req, res } = createMocks({ method: "GET", query: { q: "zzz nobody" } });
    await handler(req as never, res as never);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data.nominations).toEqual([]);
  });
});
