import { and, eq, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationSignatures } from "@/db/schema";

type DriverError = { code?: unknown; message?: unknown; constraint?: unknown; constraint_name?: unknown; cause?: DriverError };

/**
 * A unique-index violation, optionally of one named index (node-postgres and PGlite; Drizzle wraps the
 * driver's error in `cause`, and its own message quotes the SQL, so only the driver's error is read).
 */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const e = error as DriverError | null;
  const driver = e?.code === "23505" ? e : e?.cause?.code === "23505" ? e.cause : null;
  if (!driver) return false;
  if (!constraint) return true;
  return [driver.constraint, driver.constraint_name, driver.message].some((v) => typeof v === "string" && v.includes(constraint));
}

/** The rally code's unique index: a collision there draws another code. */
export const REF_CODE_INDEX = "nomination_catalysts_ref_code_unique";

/** The pair's signatures, public and private (CLAUDE.md counting rule: a private backer is counted, never named). */
export const inPair = (podcastId: string, nomineeProfileId: string): SQL =>
  and(eq(nominationSignatures.podcastId, podcastId), eq(nominationSignatures.nomineeProfileId, nomineeProfileId))!;

/** How many signatures match. */
export async function countSignatures(db: Db, where: SQL | undefined): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(nominationSignatures).where(where);
  return Number(row?.n ?? 0);
}

/** A timestamp as ISO 8601 (Postgres returns `2026-08-28 19:40:00+00`), or null. */
export const iso = (value: string | null | undefined): string | null => (value ? new Date(value).toISOString() : null);
