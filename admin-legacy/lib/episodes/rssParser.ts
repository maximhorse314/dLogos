import { parse } from "node-html-parser";
import type { RssEpisode } from "@/interfaces/podcast";
import { normalizeEpisodeGuid } from "@/constants/episodeGuid";

function stripCdata(text: string): string {
  // Handle raw CDATA wrappers
  let result = text.replace(/<!\[CDATA\[([\s\S]*?)]]>/g, "$1");
  // Handle HTML-encoded CDATA wrappers (node-html-parser may encode angle brackets)
  result = result.replace(/&lt;!\[CDATA\[([\s\S]*?)]]&gt;/g, "$1");
  return result;
}

function cleanText(text: string): string {
  if (!text) return "";
  const withoutCdata = stripCdata(text);
  const withoutHtml = withoutCdata.replace(/<[^>]*>/g, "");
  return withoutHtml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function parseDuration(str?: string): number | undefined {
  if (!str) return undefined;
  const trimmed = str.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed);
  const parts = trimmed.split(":").map(Number);
  if (parts.some(isNaN)) return undefined;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return undefined;
}

function parseRssItem(
  item: ReturnType<ReturnType<typeof parse>["querySelector"]>,
  channelImageUrl: string
): RssEpisode | null {
  if (!item) return null;
  try {
    const guid =
      normalizeEpisodeGuid(item.querySelector("guid")?.text) ||
      normalizeEpisodeGuid(item.querySelector("id")?.text) ||
      normalizeEpisodeGuid(item.querySelector("link")?.text) ||
      normalizeEpisodeGuid(item.querySelector("link")?.getAttribute("href")) ||
      "";

    // Use rawText to get un-decoded content so we can strip CDATA properly
    const rawTitle = item.querySelector("title")?.rawText?.trim()
      || item.querySelector("title")?.text?.trim()
      || "Untitled";
    const title = cleanText(rawTitle);

    const rawDesc =
      item.querySelector("itunes\\:summary")?.rawText?.trim() ||
      item.querySelector("description")?.rawText?.trim() ||
      item.querySelector("summary")?.rawText?.trim() ||
      "";
    const description = cleanText(rawDesc).substring(0, 300);

    // node-html-parser stores tag names uppercased and querySelector
    // lowercases its selector before matching, so a mixed-case selector
    // like "pubDate" can never match — the all-lowercase form is required.
    const pubDateStr =
      item.querySelector("pubdate")?.text?.trim() ||
      item.querySelector("published")?.text?.trim() ||
      item.querySelector("updated")?.text?.trim() ||
      "";
    let date_published: string | undefined;
    if (pubDateStr) {
      const parsed = new Date(pubDateStr);
      if (!isNaN(parsed.getTime())) {
        date_published = parsed.toISOString();
      }
    }

    const durationStr = item
      .querySelector("itunes\\:duration")
      ?.text?.trim();
    const duration = parseDuration(durationStr);

    const audio_url =
      item.querySelector("enclosure")?.getAttribute("url") || undefined;

    const linkEl = item.querySelector("link");
    const episode_url =
      linkEl?.getAttribute("href") || linkEl?.text?.trim() || undefined;

    const image_url =
      item.querySelector("itunes\\:image")?.getAttribute("href") ||
      item.querySelector("media\\:thumbnail")?.getAttribute("url") ||
      channelImageUrl ||
      undefined;

    // Podcasting-2.0 <podcast:transcript> tag(s).
    // EMPIRICAL NOTE: node-html-parser stores tag names uppercased (PODCAST:TRANSCRIPT)
    // but querySelector lowercases its selector before matching, so the all-lowercase
    // escaped form "podcast\\:transcript" is the only selector that works (mirrors the
    // pubdate lesson documented above). Use querySelectorAll to get all candidates, then
    // prefer the first tag whose type contains srt/vtt/json (parseable) over html.
    let transcript_url: string | undefined;
    let transcript_mime: string | undefined;
    const transcriptTags = item.querySelectorAll("podcast\\:transcript");
    if (transcriptTags.length > 0) {
      const PREFERRED_TYPES = ["srt", "vtt", "json"];
      const preferred = transcriptTags.find((t) => {
        const type = (t.getAttribute("type") ?? "").toLowerCase();
        return PREFERRED_TYPES.some((p) => type.includes(p));
      });
      const chosen = preferred ?? transcriptTags[0];
      transcript_url = chosen.getAttribute("url") ?? undefined;
      transcript_mime = chosen.getAttribute("type") ?? undefined;
    }

    return {
      guid,
      title,
      description: description || undefined,
      date_published,
      duration,
      audio_url,
      episode_url,
      image_url,
      transcript_url,
      transcript_mime,
    };
  } catch {
    return null;
  }
}

export function parseRssFeed(rssContent: string): RssEpisode[] {
  const root = parse(rssContent, {
    lowerCaseTagName: false,
    parseNoneClosedTags: true,
  });

  let channel = root.querySelector("channel");
  const isAtom = !channel;
  if (isAtom) channel = root.querySelector("feed");
  if (!channel) throw new Error("Invalid RSS/Atom feed format");

  const channelImageUrl =
    channel.querySelector("itunes\\:image")?.getAttribute("href") ||
    channel.querySelector("image url")?.text?.trim() ||
    channel.querySelector("image")?.querySelector("url")?.text?.trim() ||
    "";

  const itemTag = isAtom ? "entry" : "item";
  const episodes: RssEpisode[] = [];
  for (const item of channel.querySelectorAll(itemTag)) {
    const episode = parseRssItem(item, channelImageUrl);
    if (episode) episodes.push(episode);
  }

  episodes.sort((a, b) => {
    if (!a.date_published && !b.date_published) return 0;
    if (!a.date_published) return 1;
    if (!b.date_published) return -1;
    return new Date(b.date_published).getTime() - new Date(a.date_published).getTime();
  });
  return episodes;
}
