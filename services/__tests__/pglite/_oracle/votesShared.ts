// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { and, eq, sql } from "drizzle-orm";
import { nominationSignatures as ns } from "@/db/schema";
import type { OwnSignature, Pair } from "@/services/votes/types";

export const OWN_COLUMNS = { id: ns.id, inviteCode: ns.inviteCode, signatureNumber: ns.signatureNumber, comment: ns.comment };

export function toOwn(row: { id: string; inviteCode: string | null; signatureNumber: number | null; comment: string | null }): OwnSignature {
  return {
    id: row.id,
    inviteCode: row.inviteCode ?? null,
    signatureNumber: row.signatureNumber ?? null,
    comment: row.comment?.trim() ? row.comment : null,
  };
}

export const inPair = (pair: Pair) => and(eq(ns.podcastId, pair.podcastId), eq(ns.nomineeProfileId, pair.nomineeProfileId));

/** `podcastId:nomineeProfileId`, the key every batch answer uses. */
export const pairKey = (pair: Pair) => `${pair.podcastId}:${pair.nomineeProfileId}`;

/** The pairs as one `(podcast_id, nominee_profile_id) in (…)` predicate (at least one pair). */
export const inPairs = (pairs: readonly Pair[]) =>
  sql`(${ns.podcastId}, ${ns.nomineeProfileId}) in (${sql.join(
    pairs.map((p) => sql`(${p.podcastId}::uuid, ${p.nomineeProfileId}::uuid)`),
    sql`, `,
  )})`;

/** What a signature keeps of the voter's IP (fraud review): the client's own address, encoded, never more. */
export function ipHashOf(ip: string | null | undefined): string | null {
  const first = ip?.split(",")[0]?.trim();
  return first && first !== "unknown" ? Buffer.from(first).toString("base64").slice(0, 64) : null;
}
