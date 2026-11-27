// ops-runner/src/__tests__/podcastIndexFetchFeed.test.ts
import { FEED_USER_AGENT, fetchFeed } from "../podcastIndex/feeds/fetchFeed";

const response = (status: number, body = "", headers: Record<string, string> = {}, url = "https://feeds.example/a") =>
  ({ status, ok: status >= 200 && status < 300, url, headers: new Headers(headers), text: async () => body }) as unknown as Response;

describe("fetchFeed", () => {
  it("sends the conditional headers and our user agent", async () => {
    const f = jest.fn(async () => response(304));
    const r = await fetchFeed("https://feeds.example/a", { etag: '"e1"', lastModified: "Mon, 12 Oct 2026 00:00:00 GMT" }, f as any);
    expect(r).toEqual({ kind: "not_modified", status: 304 });
    const headers = (f.mock.calls[0] as any)[1].headers as Record<string, string>;
    expect(headers["If-None-Match"]).toBe('"e1"');
    expect(headers["If-Modified-Since"]).toBe("Mon, 12 Oct 2026 00:00:00 GMT");
    expect(headers["User-Agent"]).toBe(FEED_USER_AGENT);
  });

  it("returns the body, validators and the final URL after redirects", async () => {
    const f = jest.fn(async () => response(200, "<rss/>", { etag: '"e2"', "last-modified": "x" }, "https://feeds.megaphone.fm/new"));
    expect(await fetchFeed("https://old.example/a", {}, f as any)).toEqual({
      kind: "ok", status: 200, body: "<rss/>", etag: '"e2"', lastModified: "x", finalUrl: "https://feeds.megaphone.fm/new",
    });
  });

  it.each([
    [404, "http_4xx"],
    [410, "gone"],
    [503, "http_5xx"],
  ])("maps HTTP %i to %s", async (status, code) => {
    const f = jest.fn(async () => response(status));
    expect(await fetchFeed("https://feeds.example/a", {}, f as any)).toEqual({ kind: "failed", code, status });
  });

  it("maps an abort to timeout and other throws to network", async () => {
    const abort = jest.fn(async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; });
    expect(await fetchFeed("https://feeds.example/a", {}, abort as any)).toEqual({ kind: "failed", code: "timeout", status: null });
    const boom = jest.fn(async () => { throw new Error("ECONNRESET"); });
    expect(await fetchFeed("https://feeds.example/a", {}, boom as any)).toEqual({ kind: "failed", code: "network", status: null });
  });
});
