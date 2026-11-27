/**
 * A featured video's permalink: the nomination page with `?video=<id>`. Opening
 * it plays that video in the page's video dialog (`ActionHost`).
 */

export const VIDEO_PARAM = "video";

export function videoPermalink(pageUrl: string, videoId: string): string {
  const url = new URL(pageUrl);
  url.searchParams.set(VIDEO_PARAM, videoId);
  return url.toString();
}

/** The video id a URL's search string asks for, or null. */
export function requestedVideoId(search: string): string | null {
  const id = new URLSearchParams(search).get(VIDEO_PARAM)?.trim();
  return id ? id : null;
}
