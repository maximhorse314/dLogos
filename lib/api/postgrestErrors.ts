/**
 * A Postgres statement timeout (SQLSTATE 57014) as surfaced by PostgREST /
 * supabase-js, or by Drizzle (which wraps the driver's error as `cause`). It means "this read or write did not finish in time" (a missing
 * index, load, or a lock wait), so a caller should answer "try again", never a
 * false "not found".
 */
export function isStatementTimeout(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "57014" || e?.cause?.code === "57014";
}
