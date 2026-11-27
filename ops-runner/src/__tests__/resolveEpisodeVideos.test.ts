import { resolveEpisodeVideos } from "../services/podchaser/resolveEpisodeVideos";

jest.mock("../log", () => ({ log: { warn: jest.fn(), error: jest.fn(), info: jest.fn() } }));

// The guard's network call is stubbed per-test. Default: unknown length, which
// fails OPEN, so every pre-existing case keeps asserting what it always did.
jest.mock("../services/youtube/channel", () => ({
  resolveChannelId: jest.fn(async () => null),
  fetchChannelUploads: jest.fn(async () => []),
}));
import { fetchChannelUploads } from "../services/youtube/channel";
const mockUploads = fetchChannelUploads as jest.Mock;

jest.mock("../services/youtube/duration", () => {
  const actual = jest.requireActual("../services/youtube/duration");
  return { ...actual, fetchVideoDurationSeconds: jest.fn(async () => null) };
});
import { fetchVideoDurationSeconds } from "../services/youtube/duration";
const mockDuration = fetchVideoDurationSeconds as jest.Mock;

interface Updated { id: string; patch: Record<string, unknown> }

// The resolver's data is services/episodes (videos.ts, PGlite-tested in the app); here it is a
// double that serves the watch set and the pending episodes, and records each answer in the
// column shape the old assertions read.
jest.mock("@/services/episodes", () => ({
  listVideoWatchShows: jest.fn(),
  listEpisodesAwaitingVideo: jest.fn(),
  saveYoutubeChannelId: jest.fn(),
  recordEpisodeVideo: jest.fn(),
}));
import { listEpisodesAwaitingVideo, listVideoWatchShows, recordEpisodeVideo } from "@/services/episodes";

function makeEpisodes(opts: {
  podcasts: any[];
  episodesByPodcast: Record<string, any[]>;
  updated: Updated[];
  discoveries?: any[];
}) {
  (listVideoWatchShows as jest.Mock).mockResolvedValue(opts.podcasts.map((p) => ({ youtube_channel_url: null, youtube_channel_id: null, ...p })));
  (listEpisodesAwaitingVideo as jest.Mock).mockImplementation(async (_db: unknown, input: { podcastIds: string[] }) => {
    opts.discoveries?.push(input);
    return input.podcastIds.flatMap((pid) => (opts.episodesByPodcast[pid] ?? []).map((e) => ({ duration_seconds: null, date_published: null, ...e, podcast_id: pid })));
  });
  (recordEpisodeVideo as jest.Mock).mockImplementation(async (_db: unknown, { episodeId, video }: { episodeId: string; video: { id: string; source: string } | null }) => {
    const checked = { youtube_checked_at: new Date().toISOString() };
    opts.updated.push({
      id: episodeId,
      patch: video ? { youtube_url: `https://www.youtube.com/watch?v=${video.id}`, youtube_video_id: video.id, youtube_source: video.source, ...checked } : checked,
    });
  });
}

function podchaserReturning(videos: { guid: string; youtubeId: string }[]) {
  // A fetch double that answers PER EPISODE, keyed on the guid the resolver
  // sends: listed guids get their mapping, anything else is a known episode
  // with no video (a miss, not an error).
  const byGuid = new Map(videos.map((v) => [v.guid, v.youtubeId]));
  return {
    apiKey: "k",
    fetch: (async (_url: string, init: any) => {
      const guid = JSON.parse(String(init.body)).variables.guid as string;
      const id = byGuid.get(guid);
      return {
        ok: true,
        status: 200,
        headers: { get: (h: string) => (h.toLowerCase() === "x-podchaser-points-remaining" ? "5000" : null) },
        json: async () => ({
          data: { episode: { id: "e", youtubeMappings: id ? [{ youtubeId: id }] : [] } },
        }),
      };
    }) as unknown as typeof fetch,
  };
}

describe("resolveEpisodeVideos", () => {
  it("writes the video onto the episode whose guid matches", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: { "pod-1": [{ id: "ep-1", guid: "g1", youtube_checked_at: null }] },
      updated,
    });

    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "g1", youtubeId: "vid1" }]),
    });

    expect(report.episodesMatched).toBe(1);
    expect(updated[0].patch).toMatchObject({
      youtube_url: "https://www.youtube.com/watch?v=vid1",
      youtube_video_id: "vid1",
      youtube_source: "podchaser",
    });
  });

  it("matches across a CDATA-wrapped guid that predates the parser fix", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "<![CDATA[g1]]>", youtube_checked_at: null }],
      },
      updated,
    });

    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "g1", youtubeId: "vid1" }]),
    });
    expect(report.episodesMatched).toBe(1);
  });

  it("STAMPS a miss so it is never re-queried forever, without inventing a url", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: { "pod-1": [{ id: "ep-miss", guid: "nope", youtube_checked_at: null }] },
      updated,
    });

    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "other", youtubeId: "vid9" }]),
    });

    expect(report.episodesMatched).toBe(0);
    expect(report.episodesMissed).toBe(1);
    expect(Object.keys(updated[0].patch)).toEqual(["youtube_checked_at"]);
    expect(updated[0].patch).not.toHaveProperty("youtube_url");
  });

  it("keeps sweeping when one lookup throws, and does NOT stamp the failed episode", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [
        { id: "pod-1", name: "Bad", feed_url: "https://feeds/bad" },
        { id: "pod-2", name: "Good", feed_url: "https://feeds/good" },
      ],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-a", guid: "ga", youtube_checked_at: null }],
        "pod-2": [{ id: "ep-b", guid: "gb", youtube_checked_at: null }],
      },
      updated,
    });

    let call = 0;
    const podchaser = {
      apiKey: "k",
      fetch: (async () => {
        call++;
        if (call === 1) throw new Error("network down");
        return {
          ok: true, status: 200,
          headers: { get: () => null },
          json: async () => ({
            data: { episode: { id: "e", youtubeMappings: [{ youtubeId: "vidb" }] } },
          }),
        };
      }) as unknown as typeof fetch,
    };

    const report = await resolveEpisodeVideos({ podchaser });
    expect(report.podcastsConsidered).toBe(2);
    expect(report.episodesMatched).toBe(1);
    expect(updated.some((u) => u.id === "ep-b")).toBe(true);
  });
});

describe("resolveEpisodeVideos duration guard", () => {
  beforeEach(() => mockDuration.mockReset().mockResolvedValue(null));

  it("accepts a video whose length matches the episode", async () => {
    mockDuration.mockResolvedValue(9109); // 151m49s of video
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "g1", duration_seconds: 9198, youtube_checked_at: null }],
      },
      updated,
    });
    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "g1", youtubeId: "vid1" }]),
    });
    expect(report.episodesMatched).toBe(1);
    expect(report.episodesRejected).toBe(0);
  });

  it("REJECTS a clip standing in for the episode, writing no url", async () => {
    mockDuration.mockResolvedValue(480); // an 8-minute highlight
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "g1", duration_seconds: 5540, youtube_checked_at: null }],
      },
      updated,
    });
    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "g1", youtubeId: "clip1" }]),
    });
    expect(report.episodesMatched).toBe(0);
    expect(report.episodesRejected).toBe(1);
    expect(Object.keys(updated[0].patch)).toEqual(["youtube_checked_at"]);
    expect(updated[0].patch).not.toHaveProperty("youtube_url");
  });

  it("accepts when the video length cannot be determined (fails open)", async () => {
    mockDuration.mockResolvedValue(null);
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "g1", duration_seconds: 5540, youtube_checked_at: null }],
      },
      updated,
    });
    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "g1", youtubeId: "vid1" }]),
    });
    expect(report.episodesMatched).toBe(1);
  });

  it("does not spend a request when the episode has no duration to compare", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "g1", duration_seconds: null, youtube_checked_at: null }],
      },
      updated,
    });
    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "g1", youtubeId: "vid1" }]),
    });
    expect(report.episodesMatched).toBe(1);
    expect(mockDuration).not.toHaveBeenCalled();
  });
});

describe("resolveEpisodeVideos native-first", () => {
  beforeEach(() => {
    mockDuration.mockReset().mockResolvedValue(null);
    mockUploads.mockReset().mockResolvedValue([]);
  });

  it("resolves natively from the channel feed and never consults the vendor", async () => {
    mockUploads.mockResolvedValue([
      { videoId: "native1", title: "Full Episode", published: "2026-08-26T17:10:00Z" },
      { videoId: "short1", title: "clip", published: "2026-08-26T18:00:00Z" },
    ]);
    // native matching measures candidates; full-length for native1, clip for short1
    mockDuration.mockImplementation(async (_deps: unknown, id: string) => (id === "native1" ? 9109 : 300));

    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x",
                   youtube_channel_id: "UCabc", youtube_channel_url: "https://youtube.com/@show" }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "g1", duration_seconds: 9198,
                    date_published: "2026-08-26T17:00:00Z", youtube_checked_at: null }],
      },
      updated,
    });

    let vendorCalls = 0;
    const podchaser = { apiKey: "k", fetch: (async () => { vendorCalls++; throw new Error("must not be called"); }) as unknown as typeof fetch };

    const report = await resolveEpisodeVideos({ podchaser });
    expect(report.matchedNative).toBe(1);
    expect(report.matchedPodchaser).toBe(0);
    expect(vendorCalls).toBe(0);
    expect(updated[0].patch).toMatchObject({
      youtube_video_id: "native1",
      youtube_source: "rss",
    });
  });

  it("falls back to the vendor when the native pass cannot prove uniqueness", async () => {
    mockUploads.mockResolvedValue([
      { videoId: "a", title: "x", published: "2026-08-26T17:00:00Z" },
      { videoId: "b", title: "y", published: "2026-08-26T18:00:00Z" },
    ]);
    mockDuration.mockResolvedValue(9109); // BOTH full-length -> ambiguous -> null

    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x",
                   youtube_channel_id: "UCabc", youtube_channel_url: null }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "g1", duration_seconds: 9198,
                    date_published: "2026-08-26T17:00:00Z", youtube_checked_at: null }],
      },
      updated,
    });

    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "g1", youtubeId: "vendor1" }]),
    });
    expect(report.matchedPodchaser).toBe(1);
    expect(updated[0].patch).toMatchObject({ youtube_video_id: "vendor1", youtube_source: "podchaser" });
  });

  it("runs native-only when no vendor is configured, stamping unresolved as misses", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x",
                   youtube_channel_id: "UCabc", youtube_channel_url: null }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-1", guid: "g1", duration_seconds: 9198,
                    date_published: "2026-08-26T17:00:00Z", youtube_checked_at: null }],
      },
      updated,
    });
    const report = await resolveEpisodeVideos({}); // no podchaser at all
    expect(report.episodesMissed).toBe(1);
    expect(Object.keys(updated[0].patch)).toEqual(["youtube_checked_at"]);
  });
});

describe("resolveEpisodeVideos same-day episodes", () => {
  beforeEach(() => {
    mockDuration.mockReset().mockResolvedValue(null);
    mockUploads.mockReset().mockResolvedValue([]);
  });

  const youngPublished = () => new Date(Date.now() - 2 * 3_600_000).toISOString();
  const agedPublished = () => new Date(Date.now() - 20 * 3_600_000).toISOString();

  it("resolves a two-hour-old episode natively, never consulting the vendor", async () => {
    mockUploads.mockResolvedValue([
      { videoId: "fresh1", title: "Full Episode", published: youngPublished() },
    ]);
    mockDuration.mockImplementation(async (_deps: unknown, id: string) =>
      id === "fresh1" ? 9109 : 300,
    );

    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x",
                   youtube_channel_id: "UCabc", youtube_channel_url: null }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-young", guid: "g1", duration_seconds: 9198,
                    date_published: youngPublished(), youtube_checked_at: null }],
      },
      updated,
    });

    let vendorCalls = 0;
    const podchaser = { apiKey: "k", fetch: (async () => { vendorCalls++; throw new Error("must not be called"); }) as unknown as typeof fetch };

    const report = await resolveEpisodeVideos({ podchaser });
    expect(report.matchedNative).toBe(1);
    expect(vendorCalls).toBe(0);
    expect(updated[0].patch).toMatchObject({ youtube_video_id: "fresh1", youtube_source: "rss" });
  });

  it("leaves a young unproven episode UNSTAMPED and defers it, sparing the vendor", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x",
                   youtube_channel_id: "UCabc", youtube_channel_url: null }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-young", guid: "g1", duration_seconds: 9198,
                    date_published: youngPublished(), youtube_checked_at: null }],
      },
      updated,
    });

    let vendorCalls = 0;
    const podchaser = { apiKey: "k", fetch: (async () => { vendorCalls++; throw new Error("must not be called"); }) as unknown as typeof fetch };

    const report = await resolveEpisodeVideos({ podchaser });
    expect(report.episodesDeferred).toBe(1);
    expect(report.episodesMissed).toBe(0);
    expect(vendorCalls).toBe(0);
    expect(updated).toHaveLength(0); // no stamp: the next sweep retries for free
  });

  it("still consults the vendor and stamps the miss once an episode has aged in", async () => {
    const updated: Updated[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: {
        "pod-1": [{ id: "ep-aged", guid: "nope", duration_seconds: 9198,
                    date_published: agedPublished(), youtube_checked_at: null }],
      },
      updated,
    });

    const report = await resolveEpisodeVideos({ podchaser: podchaserReturning([{ guid: "other", youtubeId: "vid9" }]),
    });
    expect(report.episodesMissed).toBe(1);
    expect(report.episodesDeferred).toBe(0);
    expect(Object.keys(updated[0].patch)).toEqual(["youtube_checked_at"]);
  });

  it("discovery re-offers stamped misses through a bounded recheck window by default", async () => {
    const discoveries: any[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: { "pod-1": [] },
      updated: [],
      discoveries,
    });

    await resolveEpisodeVideos({});
    expect(discoveries).toHaveLength(1);
    // Unchecked rows always qualify; stamped misses only while young (recheckFloor: 7 days) AND stale (recheckBefore: a day).
    const day = 86_400_000;
    expect(Date.now() - Date.parse(discoveries[0].recheckBefore)).toBeGreaterThanOrEqual(day - 1000);
    expect(Date.now() - Date.parse(discoveries[0].recheckFloor)).toBeGreaterThanOrEqual(7 * day - 1000);
  });

  it("an explicit recheckBefore overrides the default cadence", async () => {
    const discoveries: any[] = [];
    makeEpisodes({
      podcasts: [{ id: "pod-1", name: "Show", feed_url: "https://feeds/x" }],
      episodesByPodcast: { "pod-1": [] },
      updated: [],
      discoveries,
    });

    await resolveEpisodeVideos({}, { recheckBefore: "2026-01-01T00:00:00.000Z" });
    expect(discoveries[0].recheckBefore).toBe("2026-01-01T00:00:00.000Z");
  });
});
