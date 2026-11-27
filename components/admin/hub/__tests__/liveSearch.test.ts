// components/admin/hub/__tests__/liveSearch.test.ts
import { createLiveHubSearchSource } from "@/components/admin/hub/data/liveSearch";

// These three endpoints are public (`withPublicReadApi`), so the source never
// asks for a token -- but its module neighbour imports the auth service, which
// builds a Supabase client at import time and `.env.local` is not loaded under
// NODE_ENV=test.
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn(async () => "unused") }));
// A bare filename resolves against the avatar bucket, which needs this set.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";

const PODCAST_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const PROFILE_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

function reply(data: unknown) {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data }) } as unknown as Response);
}
const urlOf = (i = 0) => String(fetchMock.mock.calls[i][0]);

describe("live hub search source", () => {
  it("finds podcasts through the shared search endpoint and keeps the artwork it was given", async () => {
    reply({
      podcasts: [
        // The endpoint has ALREADY proxied this; proxying it again 404s.
        { id: PODCAST_ID, name: "The Joe Rogan Experience", slug: "jre", image_url: "/api/v2/image-proxy?url=cdn" },
        { id: "no-slug", name: "Nameless" },
      ],
    });
    const results = await createLiveHubSearchSource().search("podcast", "rogan");

    expect(urlOf()).toBe("/api/v2/podcasts?search=rogan&limit=10");
    expect(results).toHaveLength(1);
    expect(results[0]).toEqual({
      kind: "podcast",
      key: PODCAST_ID,
      name: "The Joe Rogan Experience",
      href: expect.stringContaining("/podcasts/jre"),
      podcast: { id: PODCAST_ID, slug: "jre", name: "The Joe Rogan Experience", imageUrl: "/api/v2/image-proxy?url=cdn" },
    });
    expect(results[0].href.startsWith("http")).toBe(true);
  });

  it("routes a handle query to x_handle and a name query to name, never minting profiles", async () => {
    reply([]);
    const src = createLiveHubSearchSource();

    await src.search("speaker", "saylor");
    expect(urlOf()).toBe("/api/v2/profiles/search?name=saylor&limit=10&skipAutoCreate=true");

    fetchMock.mockClear();
    reply([]);
    await src.search("speaker", "@saylor");
    // skipAutoCreate is load-bearing on BOTH: without it this route Apify-CREATES
    // a profile for a handle-shaped query, so typing would mint rows (j200).
    expect(urlOf()).toBe("/api/v2/profiles/search?x_handle=%40saylor&limit=10&skipAutoCreate=true");
  });

  it("composes a speaker's name and resolves a bare filename against the avatar bucket", async () => {
    // `profiles` has no `name` column (g140), and image_url arrives RAW — a bare
    // filename through the proxy alone renders podcast placeholder art on a face (g66).
    reply([{ id: PROFILE_ID, first_name: "Michael", last_name: "Saylor", slug: "michael-saylor", x_handle: "@saylor", image_url: "saylor.jpg" }]);
    const [speaker] = await createLiveHubSearchSource().search("speaker", "saylor");

    expect(speaker.name).toBe("Michael Saylor");
    expect(speaker.key).toBe(PROFILE_ID);
    expect(speaker.speaker).toEqual({
      id: PROFILE_ID,
      slug: "michael-saylor",
      name: "Michael Saylor",
      xHandle: "@saylor",
      imageUrl: expect.stringContaining("avatars"),
    });
    expect(speaker.speaker?.imageUrl).not.toBe("/images/podcast_banner.png");
    expect(speaker.href).toContain("/profiles/michael-saylor");
  });

  it("maps a nomination onto both refs, and drops one it could not address", async () => {
    reply({
      nominations: [
        {
          id: `${PODCAST_ID}:${PROFILE_ID}`,
          podcast_id: PODCAST_ID,
          podcast_name: "The Joe Rogan Experience",
          podcast_slug: "jre",
          podcast_image_url: "/api/v2/image-proxy?url=cdn",
          speaker_name: "Michael Saylor",
          speaker_slug: "michael-saylor",
          speaker_image_url: "https://pbs.twimg.com/x.jpg",
          x_handle: "@saylor",
          href: "/podcasts/jre/guests/michael-saylor",
        },
        // A legacy row keyed on a handle: the hub's routes need a profile uuid,
        // so this one cannot be opened at all.
        { id: `${PODCAST_ID}:saylor`, podcast_id: PODCAST_ID, podcast_name: "JRE", speaker_name: "Saylor", href: "/x" },
      ],
    });
    const results = await createLiveHubSearchSource().search("nomination", "saylor");

    expect(urlOf()).toBe("/api/v2/search/nominations?q=saylor&limit=10");
    expect(results).toHaveLength(1);
    expect(results[0].key).toBe(`${PODCAST_ID}:${PROFILE_ID}`);
    expect(results[0].name).toBe("Michael Saylor on The Joe Rogan Experience");
    expect(results[0].podcast?.id).toBe(PODCAST_ID);
    expect(results[0].speaker?.id).toBe(PROFILE_ID);
    expect(results[0].href).toContain("/podcasts/jre/guests/michael-saylor");
  });

  it("asks nothing of the endpoints below their own two-character floor", async () => {
    const results = await createLiveHubSearchSource().search("podcast", " r ");
    expect(results).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets a failed search fail, rather than reporting it as nothing matched", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "search_failed", message: "Failed to search nominations" }),
    } as unknown as Response);
    await expect(createLiveHubSearchSource().search("nomination", "saylor")).rejects.toThrow("Failed to search nominations");
  });
});
