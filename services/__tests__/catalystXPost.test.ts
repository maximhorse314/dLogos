import { fetchXPost, parseXPostId, postTextOf } from "@/services/catalysts/xPost";

// The failure paths log on purpose (an X read that failed); the log is not under test.
// The claim's reads and writes are tested on real SQL: services/__tests__/pglite/catalysts.pglite.ts.
beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());


const TWEET = {
  id_str: "1830000000000000001",
  created_at: "2026-09-03T17:20:00.000Z",
  text: "@lexfridman Nathan Fielder on Lex would be the most uncomfortable 3 hours in podcast history https://t.co/abc https://t.co/media",
  display_text_range: [12, 109],
  entities: {
    urls: [{ url: "https://t.co/abc", display_url: "example.com/x", expanded_url: "https://example.com/x", indices: [93, 109] }],
    hashtags: [],
    user_mentions: [],
    symbols: [],
  },
  user: {
    id_str: "4242",
    name: "Maya Chen",
    screen_name: "MayaWrites",
    profile_image_url_https: "https://pbs.twimg.com/profile_images/1/abc_normal.jpg",
  },
};

describe("parseXPostId", () => {
  it("reads the status id from x.com and twitter.com links", () => {
    expect(parseXPostId("https://x.com/MayaWrites/status/1830000000000000001")).toBe("1830000000000000001");
    expect(parseXPostId("https://twitter.com/mayawrites/status/1830000000000000001?s=20&t=x")).toBe("1830000000000000001");
    expect(parseXPostId("https://mobile.twitter.com/mayawrites/status/1830000000000000001/photo/1")).toBe("1830000000000000001");
    expect(parseXPostId("x.com/mayawrites/status/1830000000000000001")).toBe("1830000000000000001");
  });

  it("refuses anything that is not an X post", () => {
    expect(parseXPostId("https://x.com/mayawrites")).toBeNull();
    expect(parseXPostId("https://evil.com/x.com/a/status/1")).toBeNull();
    expect(parseXPostId("https://reddit.com/r/x/comments/1")).toBeNull();
    expect(parseXPostId("")).toBeNull();
  });
});

describe("postTextOf", () => {
  it("drops the leading reply mentions and expands links", () => {
    expect(postTextOf(TWEET as any)).toBe(
      "Nathan Fielder on Lex would be the most uncomfortable 3 hours in podcast history example.com/x",
    );
  });
});

describe("fetchXPost", () => {
  it("returns the post and its author", async () => {
    const getTweet = jest.fn().mockResolvedValue(TWEET);
    const result = await fetchXPost("https://twitter.com/MayaWrites/status/1830000000000000001", { getTweet });
    expect(getTweet).toHaveBeenCalledWith("1830000000000000001");
    expect(result).toEqual({
      ok: true,
      post: {
        id: "1830000000000000001",
        url: "https://x.com/mayawrites/status/1830000000000000001",
        text: "Nathan Fielder on Lex would be the most uncomfortable 3 hours in podcast history example.com/x",
        postedAt: "2026-09-03T17:20:00.000Z",
        author: {
          handle: "@mayawrites",
          name: "Maya Chen",
          avatarUrl: "https://pbs.twimg.com/profile_images/1/abc_400x400.jpg",
          xUserId: "4242",
        },
      },
    });
  });

  it("says not_found for a deleted or protected post", async () => {
    const result = await fetchXPost("https://x.com/a/status/1", { getTweet: jest.fn().mockResolvedValue(undefined) });
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("says unavailable when X errors, and invalid_url without asking X", async () => {
    const getTweet = jest.fn().mockRejectedValue(new Error("boom"));
    expect(await fetchXPost("https://x.com/a/status/1", { getTweet })).toEqual({ ok: false, reason: "unavailable" });
    expect(await fetchXPost("https://x.com/a", { getTweet })).toEqual({ ok: false, reason: "invalid_url" });
    expect(getTweet).toHaveBeenCalledTimes(1);
  });
});
