import { AppError, logEvent } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";
import { hasApifyToken, runXProfileActor } from "@/services/apify";
import { bareHandle, toHandle } from "@/services/profiles/identity";
import { retryWithBackoff } from "@/utils/asyncQueue";

/**
 * X PROFILES: the one way the app reads a person's X profile (name, bio, photo, followers), over
 * Apify's profile scraper (`services/apify.ts`, private to this service). Answers are cached in
 * memory for 30 minutes per instance, a "nobody by that handle" too, so a bulk import or a retry
 * storm scrapes each handle once.
 */

/** A person's public X profile. */
export interface XProfile {
  /** Canonical `@lowercase`. */
  handle: string;
  /** X's own account id. */
  id: string | null;
  name: string | null;
  bio: string | null;
  /** The full-size photo URL (X's `_normal` suffix dropped); store it before saving it on a row. */
  avatarUrl: string | null;
  followers: number;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, { profile: XProfile | null; at: number }>();

/** X's `_normal` avatar URL at full size (any other URL unchanged). */
export function highResAvatar(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.includes("_normal.") ? url.replace("_normal.", ".") : url;
}

/** "First Last" split the way profiles store a scraped name: the first word, then the rest. */
export function splitName(name: string | null | undefined): { firstName: string | null; lastName: string | null } {
  const [first = "", ...rest] = (name ?? "").trim().split(/\s+/);
  return { firstName: first || null, lastName: rest.join(" ") || null };
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function toXProfile(handle: string, item: Record<string, unknown>): XProfile {
  const followers = Number(item.sub_count);
  return {
    handle,
    id: item.id == null ? null : String(item.id),
    name: text(item.name),
    bio: text(item.desc),
    avatarUrl: highResAvatar(text(item.avatar)),
    followers: Number.isFinite(followers) ? followers : 0,
  };
}

const RETRYABLE = /memory limit|timeout|ECONNRESET/i;

/**
 * The X profile for a handle (bare, `@` or any case), or null when X has no active account by
 * that name (not found, suspended). Demo mode answers null without calling Apify. Throws
 * `unavailable` when the lookup itself fails (no token, Apify down or over its memory limit after
 * two retries): the caller decides whether that blocks its work.
 */
export async function getProfile(handle: string): Promise<XProfile | null> {
  const canonical = toHandle(handle);
  if (!canonical || isDemoMode()) return null;
  const hit = cache.get(canonical);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.profile;
  if (!hasApifyToken()) throw new AppError("unavailable", { details: { reason: "no_apify_token" } });

  let item: Record<string, unknown> | null;
  try {
    item = await retryWithBackoff(() => runXProfileActor(bareHandle(canonical)), {
      maxRetries: 2,
      initialDelayMs: 5000,
      maxDelayMs: 30_000,
      isRetryable: (error) => RETRYABLE.test((error as Error)?.message ?? ""),
      onRetry: (attempt, error, delayMs) => logEvent("warn", "[xProfiles] Apify retry", { handle: canonical, attempt, delayMs, error }),
    });
  } catch (error) {
    throw new AppError("unavailable", { details: { reason: "apify_failed", handle: canonical }, cause: error });
  }
  const profile = item ? toXProfile(canonical, item) : null;
  cache.set(canonical, { profile, at: Date.now() });
  return profile;
}
