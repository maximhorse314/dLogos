import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

/**
 * The keyless half of native resolution: a channel's newest uploads, straight
 * from YouTube's public RSS. No API key, no quota, ~25KB.
 *
 * The feed only carries the newest ~15 uploads, which is exactly enough for a
 * NEW-RELEASE pipeline (the resolver's recent-window and min-age gates mean an
 * episode is matched within days of airing) and useless for back catalogs —
 * which are out of scope by design.
 */

export interface ChannelUpload {
  videoId: string;
  title: string;
  /** ISO timestamp. */
  published: string;
}

export interface YoutubeFetchDeps {
  fetch?: typeof fetch;
}

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";

/**
 * Channel URL -> channel id. A /channel/UC... URL answers immediately; an
 * @handle URL needs one page fetch to read the canonical id out of the page
 * payload. Returns null on anything it cannot prove — the caller falls back
 * rather than guessing, because a wrong channel id would resolve every episode
 * of one show against another show's uploads.
 */
export async function resolveChannelId(
  deps: YoutubeFetchDeps,
  channelUrl: string,
): Promise<string | null> {
  const direct = /youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/.exec(channelUrl);
  if (direct) return direct[1];

  const doFetch = deps.fetch ?? fetch;
  try {
    const res = await doFetch(channelUrl, {
      headers: { "User-Agent": BROWSER_UA, "Accept-Language": "en-US,en;q=0.9" },
    });
    if (!res.ok) return null;
    const html = await res.text();
    // Serialization varies per channel page: some carry "channelId":"UC..." in
    // the player payload, others only the canonical /channel/UC... link (JRE
    // does — measured). The canonical link is checked first because it is the
    // page's own self-identification.
    const canonical = /youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/.exec(html);
    if (canonical) return canonical[1];
    const payload = /"channelId":"(UC[A-Za-z0-9_-]{22})"/.exec(html);
    return payload ? payload[1] : null;
  } catch (err) {
    log.warn("channel id resolution failed", {
      channelUrl,
      error: errorMessage(err),
    });
    return null;
  }
}

/** Newest uploads for a channel. Empty on any failure — the caller falls back. */
export async function fetchChannelUploads(
  deps: YoutubeFetchDeps,
  channelId: string,
): Promise<ChannelUpload[]> {
  const doFetch = deps.fetch ?? fetch;
  try {
    const res = await doFetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
      { headers: { "User-Agent": BROWSER_UA } },
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const uploads: ChannelUpload[] = [];
    for (const entry of xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []) {
      const videoId = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(entry)?.[1];
      const title = /<title>([\s\S]*?)<\/title>/.exec(entry)?.[1] ?? "";
      const published = /<published>([^<]+)<\/published>/.exec(entry)?.[1];
      if (videoId && published) {
        uploads.push({ videoId, title: decodeXml(title), published });
      }
    }
    return uploads;
  } catch (err) {
    log.warn("channel uploads fetch failed", {
      channelId,
      error: errorMessage(err),
    });
    return [];
  }
}

function decodeXml(v: string): string {
  return v
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
