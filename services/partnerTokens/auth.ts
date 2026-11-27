import { and, count, eq, gte, isNull } from "drizzle-orm";
import { partnerApiRequests, partnerApiTokens } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError, logEvent } from "@/lib/errors";
import { hashPartnerToken } from "./token";
import type { PartnerToken } from "./types";

/**
 * Bearer auth for the partner API (/api/v2/partner/*).
 *
 * Unlike the product API (one shared env-var key), tokens live in `partner_api_tokens`: minted and
 * revoked from the admin, one per consumer. Lookup is by sha256 hash: the database never holds a
 * plaintext token, and an equality lookup on a hash is not a timing oracle for the token.
 *
 * Throws `unauthorized` with `details.reason` "missing" (no bearer) or "invalid" (unknown or
 * revoked: indistinguishable on purpose).
 */
export async function authenticatePartnerToken(db: Db, { authorization }: { authorization: string | null | undefined }): Promise<PartnerToken> {
  const presented = /^Bearer\s+(.+)$/i.exec(authorization ?? "")?.[1];
  if (!presented) throw new AppError("unauthorized", { details: { reason: "missing" } });

  const [token] = await db
    .select({
      id: partnerApiTokens.id,
      name: partnerApiTokens.name,
      token_prefix: partnerApiTokens.tokenPrefix,
      scopes: partnerApiTokens.scopes,
      daily_request_cap: partnerApiTokens.dailyRequestCap,
      created_by: partnerApiTokens.createdBy,
      created_at: partnerApiTokens.createdAt,
      revoked_at: partnerApiTokens.revokedAt,
      last_used_at: partnerApiTokens.lastUsedAt,
    })
    .from(partnerApiTokens)
    .where(and(eq(partnerApiTokens.tokenHash, hashPartnerToken(presented)), isNull(partnerApiTokens.revokedAt)))
    .limit(1);
  if (!token) throw new AppError("unauthorized", { details: { reason: "invalid" } });

  // Bookkeeping only: a failed touch never fails the request, but it is logged.
  await db
    .update(partnerApiTokens)
    .set({ lastUsedAt: new Date().toISOString() })
    .where(eq(partnerApiTokens.id, token.id))
    .catch((error: unknown) => logEvent("warn", "[partnerTokens] last_used_at update failed", { tokenId: token.id, error }));

  return token;
}

const CAP_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Rolling 24h count of the processing requests this token enqueued. Only requests that enqueued
 * paid work are recorded (the process route), so polling never burns the cap. A failed count
 * throws: without it the cap cannot be proven to hold (fail closed).
 */
export async function countRecentPartnerRequests(db: Db, tokenId: string): Promise<number> {
  const since = new Date(Date.now() - CAP_WINDOW_MS).toISOString();
  const [row] = await db
    .select({ n: count() })
    .from(partnerApiRequests)
    .where(and(eq(partnerApiRequests.tokenId, tokenId), gte(partnerApiRequests.createdAt, since)));
  return Number(row?.n ?? 0);
}

/** One metered request in the ledger. Throws on a failed insert; the caller decides whether that fails the request. */
export async function recordPartnerRequest(db: Db, { tokenId, episodeId }: { tokenId: string; episodeId: string }): Promise<void> {
  await db.insert(partnerApiRequests).values({ tokenId, episodeId });
}
