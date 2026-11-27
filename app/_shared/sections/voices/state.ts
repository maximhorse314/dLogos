import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { extractMediaType } from "@/utils/utils";
import type { VoicesPlatform, VoicesState, VoicesTab } from "./types";

/**
 * The section's URL/swap state and its platform vocabulary — the pure half,
 * safe to import from a page's `"use server"` actions file.
 */

export const MAX_PAGE = 50;

/** Canonical pill order: All, the platforms (`CommunityHighlightsV2`'s
 *  `PLATFORM_LABELS`, plus Facebook), then Others (the links). */
export const VOICES_TABS: readonly VoicesTab[] = ["all", "youtube", "twitter", "tiktok", "instagram", "reddit", "facebook", "video", "others"];

export const PLATFORM_LABELS: Record<VoicesTab, string> = {
  all: "All",
  youtube: "YouTube",
  twitter: "X",
  tiktok: "TikTok",
  instagram: "Instagram",
  reddit: "Reddit",
  facebook: "Facebook",
  video: "Video",
  others: "Others",
};

/** Every platform a nomination page offers from the start (`filters: "every"`), in the
 *  original's display order (`CANONICAL_PLATFORM_ORDER`). */
export const EVERY_PLATFORM: readonly VoicesPlatform[] = ["youtube", "twitter", "reddit", "tiktok", "instagram", "facebook"];

/** The house Icon atom variant for each platform's brand mark (X's atom is "x"). */
export const PLATFORM_ICON: Partial<Record<VoicesPlatform, string>> = {
  youtube: "youtube",
  twitter: "x",
  reddit: "reddit",
  tiktok: "tiktok",
  instagram: "instagram",
  facebook: "facebook",
};

/** A media row's pill, or null for an audio / unrecognised URL — that row
 *  renders as a link card and has no pill of its own. */
export function platformOf(item: Pick<PodcastEmbeddedMedia, "asset_url" | "asset_type">): VoicesPlatform | null {
  if (item.asset_type === "link") return null;
  const type = extractMediaType(item.asset_url ?? "");
  return type && type !== "audio" ? type : null;
}

/** Parses and clamps a state that came from the client. */
export function parseVoicesState(state: Record<string, unknown>): VoicesState {
  const tab = VOICES_TABS.includes(state.tab as VoicesTab) ? (state.tab as VoicesTab) : "all";
  const page = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(state.page)) || 1));
  return { tab, page };
}
