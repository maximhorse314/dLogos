// ops-runner/src/__tests__/podcastIndexSchedule.test.ts
import { hostFamilyFor, nextCheckAt, pollIntervalFor } from "../podcastIndex/feeds/schedule";

describe("hostFamilyFor", () => {
  it.each([
    ["https://feeds.megaphone.fm/GLT1412515089", "megaphone"],
    ["https://feeds.simplecast.com/54nAGcIl", "simplecast"],
    ["https://www.omnycontent.com/d/playlist/abc/def/ghi/podcast.rss", "omny"],
    ["https://rss.art19.com/the-show", "art19"],
    ["https://thedailyshow.libsyn.com/rss", "libsyn"],
    ["https://feeds.acast.com/public/shows/x", "acast"],
    ["https://feeds.npr.org/510289/podcast.xml", "npr"],
    ["https://feeds.flightcast.com/abc.xml", "flightcast"],
    ["https://feeds.buzzsprout.com/123.rss", "buzzsprout"],
    ["https://example.com/feed.xml", "other"],
    ["not a url", "other"],
  ])("%s -> %s", (url, family) => {
    expect(hostFamilyFor(url)).toBe(family);
  });

  it("does not match a lookalike domain", () => {
    expect(hostFamilyFor("https://notmegaphone.fm.evil.com/x")).toBe("other");
  });
});

describe("pollIntervalFor", () => {
  it("uses the host's cache time in the realtime tier", () => {
    expect(pollIntervalFor("realtime", "megaphone", false)).toBe(180);
    expect(pollIntervalFor("realtime", "omny", false)).toBe(60);
  });

  it("falls back to a 15-minute safety poll when the feed pushes", () => {
    expect(pollIntervalFor("realtime", "simplecast", true)).toBe(900);
  });

  it("polls the standard tier every 6 hours", () => {
    expect(pollIntervalFor("standard", "megaphone", false)).toBe(21600);
  });
});

describe("nextCheckAt", () => {
  const now = new Date("2026-10-12T00:00:00Z");

  it("waits one interval after a success", () => {
    expect(nextCheckAt({ intervalS: 180, consecutiveFailures: 0, failed: false }, now).toISOString()).toBe("2026-10-12T00:03:00.000Z");
  });

  it("doubles per consecutive failure", () => {
    expect(nextCheckAt({ intervalS: 180, consecutiveFailures: 3, failed: true }, now).toISOString()).toBe("2026-10-12T00:24:00.000Z");
  });

  it("caps the backoff at 24 hours", () => {
    expect(nextCheckAt({ intervalS: 21600, consecutiveFailures: 10, failed: true }, now).toISOString()).toBe("2026-10-13T00:00:00.000Z");
  });
});
