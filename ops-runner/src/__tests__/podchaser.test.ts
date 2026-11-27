import { fetchEpisodeVideoByGuid } from "../services/podchaser";

function jsonResponse(body: unknown, headers: Record<string, string> = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
  } as unknown as Response;
}

const DEPS = { apiKey: "test-key" };

describe("podchaser per-episode video lookup", () => {
  it("addresses the episode by GUID within its RSS-identified podcast", async () => {
    let sentBody = "";
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sentBody = String(init.body);
      return jsonResponse({ data: { episode: { id: "1", youtubeMappings: [] } } });
    }) as unknown as typeof fetch;

    await fetchEpisodeVideoByGuid({ ...DEPS, fetch: fetchImpl }, {
      guid: "abc-123",
      rssUrl: "https://feeds.megaphone.fm/GLT1412515089",
    });

    // Identifier objects are the only safe addressing: Podchaser SILENTLY
    // IGNORES filters:{feedUrl} and returns an arbitrary podcast, so a
    // regression here would attach one show's videos to another's episodes.
    expect(sentBody).toMatch(/type:\s*GUID/);
    expect(sentBody).toMatch(/type:\s*RSS/);
    expect(sentBody).not.toContain("feedUrl");
    const vars = JSON.parse(sentBody).variables;
    expect(vars).toEqual({ guid: "abc-123", rss: "https://feeds.megaphone.fm/GLT1412515089" });
  });

  it("normalises a CDATA-wrapped guid before it reaches the wire", async () => {
    let sentBody = "";
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sentBody = String(init.body);
      return jsonResponse({ data: { episode: null } });
    }) as unknown as typeof fetch;

    await fetchEpisodeVideoByGuid({ ...DEPS, fetch: fetchImpl }, {
      guid: "<![CDATA[abc-123]]>",
      rssUrl: "https://feeds.example/x",
    });
    expect(JSON.parse(sentBody).variables.guid).toBe("abc-123");
  });

  it("returns the video when the mapping exists", async () => {
    const fetchImpl = (async () =>
      jsonResponse(
        { data: { episode: { id: "306734728", youtubeMappings: [{ youtubeId: "rnt0wEc9YmI" }] } } },
        { "x-podchaser-points-remaining": "6161", "x-podchaser-query-cost": "5" },
      )) as unknown as typeof fetch;

    const out = await fetchEpisodeVideoByGuid({ ...DEPS, fetch: fetchImpl }, {
      guid: "g", rssUrl: "https://feeds.example/x",
    });
    expect(out).toEqual({
      found: true,
      youtubeId: "rnt0wEc9YmI",
      youtubeUrl: "https://www.youtube.com/watch?v=rnt0wEc9YmI",
      pointsRemaining: 6161,
      queryCost: 5,
    });
  });

  it("a known episode with no mapping is found-but-videoless, not an error", async () => {
    const fetchImpl = (async () =>
      jsonResponse({ data: { episode: { id: "1", youtubeMappings: [] } } })) as unknown as typeof fetch;
    const out = await fetchEpisodeVideoByGuid({ ...DEPS, fetch: fetchImpl }, {
      guid: "g", rssUrl: "https://x",
    });
    expect(out.found).toBe(true);
    expect(out.youtubeId).toBeNull();
  });

  it("an unknown episode is found:false rather than an error", async () => {
    const fetchImpl = (async () =>
      jsonResponse({ data: { episode: null } })) as unknown as typeof fetch;
    const out = await fetchEpisodeVideoByGuid({ ...DEPS, fetch: fetchImpl }, {
      guid: "g", rssUrl: "https://x",
    });
    expect(out.found).toBe(false);
    expect(out.youtubeId).toBeNull();
  });

  it("throws on a GraphQL error so plan gating can never read as 'no video'", async () => {
    const fetchImpl = (async () =>
      jsonResponse({ errors: [{ message: "Client is not authorized to view has guests" }] })) as unknown as typeof fetch;
    await expect(
      fetchEpisodeVideoByGuid({ ...DEPS, fetch: fetchImpl }, { guid: "g", rssUrl: "https://x" }),
    ).rejects.toThrow(/not authorized/);
  });
});
