import type { ApifyClient } from "apify-client";

/**
 * The Apify client: X profile scrapes through the `danek/twitter-profile` actor. Private to
 * `services/xProfiles` (`getProfile`), the one way the app reads an X profile; `ApifyService` is
 * kept, deprecated, only for the callers not yet switched (they move to `services/xProfiles`).
 */

let client: ApifyClient | null = null;

/** True when the Apify token is configured. */
export function hasApifyToken(): boolean {
  return Boolean(process.env.APIFY_API_TOKEN);
}

/**
 * One scrape: the actor's item for a bare username, or null when X has no active account by that
 * name. Throws whatever Apify throws (no token, memory limit, timeout); never cached.
 */
export async function runXProfileActor(username: string): Promise<Record<string, unknown> | null> {
  // Loaded on use: the profiles service is on many pages' paths, and the SDK is heavy to evaluate at boot.
  client ??= new (await import("apify-client")).ApifyClient({ token: process.env.APIFY_API_TOKEN as string });
  const apify = client;
  let datasetId: string | null = null;
  try {
    const run = await apify.actor("danek/twitter-profile").call({ usernames: [username] }, { waitSecs: 60 });
    datasetId = run.defaultDatasetId;
    const { items } = await apify.dataset(datasetId).listItems();
    const item = items[0] as Record<string, unknown> | undefined;
    return item && item.status === "active" ? item : null;
  } finally {
    // The dataset holds memory on the Apify account until it is deleted.
    if (datasetId) await apify.dataset(datasetId).delete().catch(() => undefined);
  }
}

interface CacheEntry {
  data: unknown;
  timestamp: number;
}

/**
 * @deprecated `getProfile` (services/xProfiles). The old class, same behaviour (a 30-minute cache,
 * null on Apify's memory-limit error), for the callers not yet switched.
 */
export class ApifyService {
  private cache: Map<string, CacheEntry> = new Map();
  private readonly CACHE_TTL = 30 * 60 * 1000;

  public async getUserProfile(username: string): Promise<any> {
    const cleanUsername = username.replace(/^@/, "");
    const cached = this.cache.get(cleanUsername);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) return cached.data;
    try {
      const result = await runXProfileActor(cleanUsername);
      this.cache.set(cleanUsername, { data: result, timestamp: Date.now() });
      return result;
    } catch (error) {
      const errorMessage = (error as Error).message;
      if (errorMessage.includes("memory limit")) {
        console.error("Apify memory limit reached.");
        return null;
      }
      console.error(`Failed to fetch account info from Apify: ${errorMessage}`);
      throw error;
    }
  }
}
