import {
  derivePlatformTabs,
  isDLogosMediaItem,
  pageSliceCombined,
  type SayingTabId,
} from "../savingSectionTabs";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

const m = (overrides: Partial<PodcastEmbeddedMedia>): PodcastEmbeddedMedia =>
  ({
    id: overrides.id ?? "x",
    podcast_id: "p",
    x_handle: "h",
    asset_url: overrides.asset_url ?? "https://twitter.com/foo/status/1",
    description: null,
    status: "approved",
    order: overrides.order ?? 0,
    show_on_podcast: false,
    show_on_speaker: false,
    show_on_nomination: true,
    asset_type: "media",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  } as PodcastEmbeddedMedia);

describe("derivePlatformTabs", () => {
  it("returns [] when there is no media", () => {
    expect(derivePlatformTabs([])).toEqual([]);
  });

  it("returns canonical platform order, only those with content", () => {
    const media = [
      m({ id: "1", asset_url: "https://twitter.com/a/status/1" }),
      m({ id: "2", asset_url: "https://www.reddit.com/r/x/comments/1" }),
      m({ id: "3", asset_url: "https://www.youtube.com/watch?v=abc" }),
      m({ id: "4", asset_url: "https://twitter.com/b/status/2" }),
    ];
    // Canonical order is [youtube, twitter, reddit, tiktok, instagram];
    // tabs returned only for platforms present.
    expect(derivePlatformTabs(media)).toEqual(["youtube", "twitter", "reddit"]);
  });

  it("ignores unknown platforms silently", () => {
    const media = [m({ id: "1", asset_url: "https://example.com/article" })];
    expect(derivePlatformTabs(media)).toEqual([]);
  });

  it("detects facebook URLs (facebook.com, fb.com, fb.watch)", () => {
    const media = [
      m({ id: "1", asset_url: "https://www.facebook.com/zuck/posts/123" }),
      m({ id: "2", asset_url: "https://fb.watch/abc123/" }),
      m({ id: "3", asset_url: "https://fb.com/share/v/xyz/" }),
    ];
    expect(derivePlatformTabs(media)).toEqual(["facebook"]);
  });

  it("detects facebook photo URLs", () => {
    const media = [
      m({
        id: "1",
        asset_url:
          "https://www.facebook.com/photo/?fbid=1410324614463872&set=a.626026916226983",
      }),
    ];
    expect(derivePlatformTabs(media)).toEqual(["facebook"]);
  });
});

describe("pageSliceCombined", () => {
  const media = Array.from({ length: 7 }, (_, i) =>
    m({ id: `m${i}`, order: i, asset_type: "media" }),
  );
  const links = Array.from({ length: 5 }, (_, i) =>
    m({ id: `l${i}`, order: i, asset_type: "link" }),
  );
  const PAGE = 6;

  it("page 0 returns first 6 media items", () => {
    const out = pageSliceCombined(media, links, 0, PAGE);
    expect(out.map((x) => x.id)).toEqual(["m0", "m1", "m2", "m3", "m4", "m5"]);
  });

  it("page 1 spans the last media item then continues into links", () => {
    const out = pageSliceCombined(media, links, 1, PAGE);
    expect(out.map((x) => x.id)).toEqual(["m6", "l0", "l1", "l2", "l3", "l4"]);
  });

  it("returns empty for a page past all content", () => {
    const out = pageSliceCombined(media, links, 5, PAGE);
    expect(out).toEqual([]);
  });
});

describe("isDLogosMediaItem", () => {
  it("matches dLogos-owned social account URLs across platforms", () => {
    expect(isDLogosMediaItem(m({ asset_url: "https://x.com/dlogosxyz/status/1" }))).toBe(true);
    expect(isDLogosMediaItem(m({ asset_url: "https://www.tiktok.com/@artofdialogos/video/1" }))).toBe(true);
    expect(isDLogosMediaItem(m({ asset_url: "https://www.instagram.com/dlogosxyz/reel/abc/" }))).toBe(true);
    expect(isDLogosMediaItem(m({ asset_url: "https://www.facebook.com/dlogosxyz/posts/1" }))).toBe(true);
  });

  it("matches dLogos-owned YouTube channel and subreddit URLs", () => {
    expect(
      isDLogosMediaItem(
        m({ asset_url: "https://www.youtube.com/channel/UCA-Nx6OjJDJ2FKIfWMMPAoQ" }),
      ),
    ).toBe(true);
    expect(
      isDLogosMediaItem(
        m({ asset_url: "https://reddit.com/r/artofdialogos/comments/abc/example" }),
      ),
    ).toBe(true);
  });

  it("does not match non-dLogos account URLs", () => {
    expect(isDLogosMediaItem(m({ asset_url: "https://x.com/saylor/status/1" }))).toBe(false);
    expect(isDLogosMediaItem(m({ asset_url: "https://www.instagram.com/p/abc/" }))).toBe(false);
    expect(isDLogosMediaItem(m({ asset_url: "https://reddit.com/r/bitcoin/comments/abc/example" }))).toBe(false);
  });

  it("matches explicit dLogos descriptions when the URL cannot reveal the account", () => {
    expect(
      isDLogosMediaItem(
        m({
          asset_url: "https://www.instagram.com/p/abc/",
          description: "Posted by @dlogosxyz",
        }),
      ),
    ).toBe(true);
  });
});
