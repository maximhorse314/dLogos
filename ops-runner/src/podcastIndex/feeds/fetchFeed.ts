// ops-runner/src/podcastIndex/feeds/fetchFeed.ts
// One conditional GET (spec §5.1). An honest bot User-Agent lets hosts drop our
// fetches from their download statistics (IAB / OPAWG filters).
import type { FeedCheckError } from "./schedule";

export const FEED_USER_AGENT = "dLogosIndexer/1.0 (+https://dlogos.xyz/bot)";
const DEFAULT_TIMEOUT_MS = 15_000;

export type FetchFeedResult =
  | { kind: "not_modified"; status: 304 }
  | { kind: "ok"; status: number; body: string; etag: string | null; lastModified: string | null; finalUrl: string }
  | { kind: "failed"; code: FeedCheckError; status: number | null };

export async function fetchFeed(
  url: string,
  opts: { etag?: string | null; lastModified?: string | null; timeoutMs?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<FetchFeedResult> {
  const headers: Record<string, string> = {
    "User-Agent": FEED_USER_AGENT,
    Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1",
  };
  if (opts.etag) headers["If-None-Match"] = opts.etag;
  if (opts.lastModified) headers["If-Modified-Since"] = opts.lastModified;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { headers, redirect: "follow", signal: controller.signal });
    if (res.status === 304) return { kind: "not_modified", status: 304 };
    if (res.status === 410) return { kind: "failed", code: "gone", status: 410 };
    if (res.status >= 500) return { kind: "failed", code: "http_5xx", status: res.status };
    if (!res.ok) return { kind: "failed", code: "http_4xx", status: res.status };
    return {
      kind: "ok",
      status: res.status,
      body: await res.text(),
      etag: res.headers.get("etag"),
      lastModified: res.headers.get("last-modified"),
      finalUrl: res.url || url,
    };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return { kind: "failed", code: aborted ? "timeout" : "network", status: null };
  } finally {
    clearTimeout(timer);
  }
}
