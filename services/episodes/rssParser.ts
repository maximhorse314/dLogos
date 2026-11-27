import { parse, type HTMLElement } from "node-html-parser";
import type { RssEpisode } from "@/interfaces/podcast";
import { normalizeEpisodeGuid } from "@/constants/episodeGuid";
import { AppError } from "@/lib/errors";

/**
 * THE ONE RSS/Atom PARSER: the catalog sync, the podcast index's detection pass and the live
 * listing of a show never synced all read feeds through `parseFeed`. The description is kept whole
 * (capped at `DESCRIPTION_MAX`); display surfaces cut their own excerpt (`episodeExcerpt`), and the
 * speaker naming reads the credits in it.
 *
 * node-html-parser stores tag names uppercased but lowercases selectors, so namespaced tags are
 * queried all-lowercase with an escaped colon ("podcast\\:transcript"); a mixed-case selector like
 * "pubDate" never matches.
 */

export const DESCRIPTION_MAX = 20_000;

export interface ParsedPerson {
  name: string;
  role?: string;
  href?: string;
}

export interface ParsedEpisode {
  /** The guid without a CDATA wrapper (`normalizeEpisodeGuid`): the catalog's key. */
  guid: string;
  /** The guid as the feed wrote it. */
  rawGuid: string;
  title: string;
  description?: string;
  datePublished?: string;
  durationSeconds?: number;
  audioUrl?: string;
  episodeUrl?: string;
  imageUrl?: string;
  transcriptUrl?: string;
  transcriptMime?: string;
  /** `<podcast:person>` credits. */
  persons: ParsedPerson[];
}

export interface ParsedFeed {
  /** The channel's WebSub hub, when it advertises one. */
  hubUrl: string | null;
  selfUrl: string | null;
  /** Items with a guid, newest first (undated last). */
  episodes: ParsedEpisode[];
}

function stripCdata(text: string): string {
  return text.replace(/<!\[CDATA\[([\s\S]*?)]]>/g, "$1").replace(/&lt;!\[CDATA\[([\s\S]*?)]]&gt;/g, "$1");
}

function cleanText(text: string): string {
  if (!text) return "";
  return stripCdata(text)
    .replace(/<[^>]*>/g, "")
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
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  const parts = trimmed.split(":").map(Number);
  if (parts.some(isNaN)) return undefined;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return undefined;
}

function firstGuid(item: HTMLElement): { guid: string; raw: string } {
  const candidates = [item.querySelector("guid")?.text, item.querySelector("id")?.text, item.querySelector("link")?.text, item.querySelector("link")?.getAttribute("href")];
  for (const raw of candidates) {
    const guid = normalizeEpisodeGuid(raw);
    if (guid) return { guid, raw: (raw ?? "").trim() };
  }
  return { guid: "", raw: "" };
}

function parseItem(item: HTMLElement, channelImageUrl: string): ParsedEpisode | null {
  const { guid, raw } = firstGuid(item);
  if (!guid) return null;

  const rawTitle = item.querySelector("title")?.rawText?.trim() || item.querySelector("title")?.text?.trim() || "Untitled";
  const rawDesc =
    item.querySelector("itunes\\:summary")?.rawText?.trim() ||
    item.querySelector("description")?.rawText?.trim() ||
    item.querySelector("summary")?.rawText?.trim() ||
    item.querySelector("content")?.rawText?.trim() ||
    "";
  const description = cleanText(rawDesc).slice(0, DESCRIPTION_MAX);

  const pubDateStr = item.querySelector("pubdate")?.text?.trim() || item.querySelector("published")?.text?.trim() || item.querySelector("updated")?.text?.trim() || "";
  let datePublished: string | undefined;
  if (pubDateStr) {
    const d = new Date(pubDateStr);
    if (!isNaN(d.getTime())) datePublished = d.toISOString();
  }

  const linkEl = item.querySelector("link");
  // Several transcript tags: the first parseable one (srt, vtt, json) beats html.
  const transcriptTags = item.querySelectorAll("podcast\\:transcript");
  const preferred = transcriptTags.find((t) => ["srt", "vtt", "json"].some((p) => (t.getAttribute("type") ?? "").toLowerCase().includes(p))) ?? transcriptTags[0];

  const persons: ParsedPerson[] = item
    .querySelectorAll("podcast\\:person")
    .map((p) => {
      const person: ParsedPerson = { name: cleanText(p.rawText) };
      const role = p.getAttribute("role");
      const href = p.getAttribute("href");
      if (role) person.role = role.toLowerCase();
      if (href) person.href = href;
      return person;
    })
    .filter((p) => p.name.length > 0);

  return {
    guid,
    rawGuid: raw,
    title: cleanText(rawTitle),
    description: description || undefined,
    datePublished,
    durationSeconds: parseDuration(item.querySelector("itunes\\:duration")?.text),
    audioUrl: item.querySelector("enclosure")?.getAttribute("url") || undefined,
    episodeUrl: linkEl?.getAttribute("href") || linkEl?.text?.trim() || undefined,
    imageUrl: item.querySelector("itunes\\:image")?.getAttribute("href") || item.querySelector("media\\:thumbnail")?.getAttribute("url") || channelImageUrl || undefined,
    transcriptUrl: preferred?.getAttribute("url") ?? undefined,
    transcriptMime: preferred?.getAttribute("type") ?? undefined,
    persons,
  };
}

function channelLink(channel: HTMLElement, rel: string): string | null {
  const links = [...channel.querySelectorAll("atom\\:link"), ...channel.querySelectorAll("link")];
  const hit = links.find((l) => (l.getAttribute("rel") ?? "").toLowerCase() === rel && l.getAttribute("href"));
  return hit?.getAttribute("href") ?? null;
}

/** A feed's items and push links. `feed_unreadable` when the document is not RSS or Atom (an HTML page, a bot wall). */
export function parseFeed(xml: string): ParsedFeed {
  const root = parse(xml, { lowerCaseTagName: false, parseNoneClosedTags: true });
  let channel = root.querySelector("channel");
  const isAtom = !channel;
  if (isAtom) channel = root.querySelector("feed");
  if (!channel) throw new AppError("feed_unreadable");

  const channelImageUrl =
    channel.querySelector("itunes\\:image")?.getAttribute("href") ||
    channel.querySelector("image url")?.text?.trim() ||
    channel.querySelector("image")?.querySelector("url")?.text?.trim() ||
    "";

  const episodes: ParsedEpisode[] = [];
  for (const item of channel.querySelectorAll(isAtom ? "entry" : "item")) {
    const ep = parseItem(item, channelImageUrl);
    if (ep) episodes.push(ep);
  }
  episodes.sort((a, b) => {
    if (!a.datePublished && !b.datePublished) return 0;
    if (!a.datePublished) return 1;
    if (!b.datePublished) return -1;
    return b.datePublished.localeCompare(a.datePublished);
  });
  return { hubUrl: channelLink(channel, "hub"), selfUrl: channelLink(channel, "self"), episodes };
}

/** The live listing's view of a feed (a show never synced): `RssEpisode`s; the listing cuts the excerpt. */
export function parseRssFeed(xml: string): RssEpisode[] {
  return parseFeed(xml).episodes.map((e) => ({
    guid: e.guid,
    title: e.title,
    description: e.description,
    date_published: e.datePublished,
    duration: e.durationSeconds,
    audio_url: e.audioUrl,
    episode_url: e.episodeUrl,
    image_url: e.imageUrl,
    transcript_url: e.transcriptUrl,
    transcript_mime: e.transcriptMime,
  }));
}
