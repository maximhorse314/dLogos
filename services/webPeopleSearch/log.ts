import { createHash } from "crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { webSearchCalls } from "@/db/schema";
import type { Db } from "@/db/client";
import type { WebSearchCallLog } from "./types";

/**
 * Bucket a caller without storing who they are. An unsalted sha256 of an IPv4 is trivially
 * reversible (4B candidates), so this is salted with a server secret; if none is configured the
 * limit still works, it is just guessable from a leaked table, which is why the column is
 * service-role only either way. Null for an unknown caller, so it is never counted as ONE shared
 * bucket that everybody behind it would exhaust.
 */
export function callerHash(ip: string | null | undefined): string | null {
  if (!ip || ip === "unknown") return null;
  const salt = process.env.WEB_SEARCH_CALLER_SALT ?? process.env.DLOGOS_USER_COOKIE_SECRET ?? "";
  // x-forwarded-for is a list; the client is the first entry.
  const client = ip.split(",")[0].trim();
  return createHash("sha256").update(`${salt}:${client}`).digest("hex").slice(0, 32);
}

/** Record one provider call. Telemetry never turns a working search into a failed one: a failed insert is dropped. */
export async function logSearchCall(db: Db, row: WebSearchCallLog): Promise<void> {
  await db
    .insert(webSearchCalls)
    .values({
      queryNormalized: row.query_normalized,
      surface: row.surface,
      provider: row.provider,
      model: row.model,
      outcome: row.outcome,
      resultCount: row.result_count,
      searchQueries: row.search_queries,
      tokensIn: row.tokens_in,
      tokensOut: row.tokens_out,
      latencyMs: row.latency_ms,
      errorCode: row.error_code,
      callerHash: row.caller_hash,
      callerTier: row.caller_tier,
    })
    .catch(() => undefined);
}

const today = sql`date_trunc('day', now() at time zone 'utc') at time zone 'utc'`;
const n = sql<number>`count(*)::int`;

/**
 * The daily meter. Counts PROVIDER CALLS, not cached result sets: an empty or errored search costs
 * the same money as a successful one and counts against the cap.
 */
export async function countSearchCallsToday(db: Db): Promise<number> {
  const [row] = await db.select({ n }).from(webSearchCalls).where(gte(webSearchCalls.createdAt, today));
  return Number(row?.n ?? 0);
}

/** Today's calls from ONE caller, on the same ledger, so a caller cannot dodge their limit with empty searches. */
export async function countCallerCallsToday(db: Db, hash: string): Promise<number> {
  const [row] = await db.select({ n }).from(webSearchCalls).where(and(eq(webSearchCalls.callerHash, hash), gte(webSearchCalls.createdAt, today)));
  return Number(row?.n ?? 0);
}

/**
 * Is this request our own web app, or something else calling the endpoint? A browser cannot lie
 * about `Origin` / `Sec-Fetch-Site`; a non-browser client can, so this is traffic SHAPING (which
 * daily allowance), never authentication. Compared against the request's own Host.
 */
export function isAppOrigin(headers: {
  origin?: string | string[] | null;
  referer?: string | string[] | null;
  host?: string | string[] | null;
  "sec-fetch-site"?: string | string[] | null;
}): boolean {
  const one = (v: string | string[] | null | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  if (one(headers["sec-fetch-site"]) === "same-origin") return true;
  const host = one(headers.host);
  if (!host) return false;
  const from = one(headers.origin) || one(headers.referer);
  if (!from) return false;
  try {
    return new URL(from).host === host;
  } catch {
    return false;
  }
}
