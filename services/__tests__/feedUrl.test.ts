import { feedUrlCandidates } from "@/services/podcastCatalog/feedUrl";
import { isStatementTimeout } from "@/lib/api/postgrestErrors";

describe("feedUrlCandidates", () => {
  it("tries the caller's exact spelling first", () => {
    expect(feedUrlCandidates("https://feeds.megaphone.fm/GLT1412515089")![0]).toBe(
      "https://feeds.megaphone.fm/GLT1412515089"
    );
  });

  it("keeps a mixed-case stored spelling matchable AND tries the normalised one", () => {
    // Real staging rows are stored like this; URL serialisation alone would lowercase them away.
    const c = feedUrlCandidates("Https://anchor.fm/s/13eaff5c/podcast/rss")!;
    expect(c[0]).toBe("Https://anchor.fm/s/13eaff5c/podcast/rss");
    expect(c).toContain("https://anchor.fm/s/13eaff5c/podcast/rss");

    const host = feedUrlCandidates("https://SFCAthleticsPodcast.podbean.com/feed.xml")!;
    expect(host).toContain("https://SFCAthleticsPodcast.podbean.com/feed.xml");
    expect(host).toContain("https://sfcathleticspodcast.podbean.com/feed.xml");
  });

  it("covers scheme and trailing-slash spellings", () => {
    expect(feedUrlCandidates("https://feeds.example.com/show/")).toEqual(
      expect.arrayContaining([
        "https://feeds.example.com/show/",
        "https://feeds.example.com/show",
        "http://feeds.example.com/show/",
        "http://feeds.example.com/show",
      ])
    );
  });

  it("drops the fragment but keeps the query string, slash flipped before it", () => {
    const c = feedUrlCandidates("https://feeds.example.com/rss?key=abc#top")!;
    expect(c.every((u) => !u.includes("#"))).toBe(true);
    expect(c.every((u) => u.endsWith("?key=abc"))).toBe(true);
    expect(c).toContain("https://feeds.example.com/rss/?key=abc");
  });

  it("covers a bare-host feed with and without its root slash", () => {
    const c = feedUrlCandidates("https://example.com")!;
    expect(c).toEqual(expect.arrayContaining(["https://example.com", "https://example.com/"]));
  });

  it("leaves a literal holding a quote or backslash to the percent-encoded forms", () => {
    const c = feedUrlCandidates("https://feeds.example.com/rss?q=\"a\"")!;
    expect(c.some((u) => u.includes("\""))).toBe(false);
    expect(c).toContain("https://feeds.example.com/rss?q=%22a%22");
  });

  it("rejects non-http(s), junk and oversized input", () => {
    expect(feedUrlCandidates("ftp://example.com/feed")).toBeNull();
    expect(feedUrlCandidates("javascript:alert(1)")).toBeNull();
    expect(feedUrlCandidates("not a url")).toBeNull();
    expect(feedUrlCandidates("   ")).toBeNull();
    expect(feedUrlCandidates(`https://example.com/${"a".repeat(2100)}`)).toBeNull();
  });

  it("rejects input whose serialised form outgrows the limit (percent-encoding)", () => {
    // 1,996 chars in, ~11.8k chars per candidate once encoded: the gateway would 414.
    expect(feedUrlCandidates(`https://x.co/${"é".repeat(1980)}`)).toBeNull();
  });

  it("never produces more than six candidates", () => {
    for (const u of [
      "https://feeds.example.com/a/b/",
      "Http://Feeds.Example.com/a?x=1",
      "https://example.com",
      "http://example.com:80/feed",
    ]) {
      expect(feedUrlCandidates(u)!.length).toBeLessThanOrEqual(6);
    }
  });
});

describe("isStatementTimeout", () => {
  it("recognises Postgres 57014 only", () => {
    expect(isStatementTimeout({ code: "57014" })).toBe(true);
    expect(isStatementTimeout({ code: "23505" })).toBe(false);
    expect(isStatementTimeout(null)).toBe(false);
  });
});
