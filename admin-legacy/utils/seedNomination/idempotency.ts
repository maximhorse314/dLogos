// utils/seedNomination/idempotency.ts
//
// Primitives for the force_regenerate semantics shared across all 5 section
// endpoints. An endpoint either (a) skips if any AI-seeded row already exists
// for this nomination, OR (b) deletes existing AI-seeded rows before inserting
// fresh. Never touches rows that don't match the caller's `match` filter.
//
// Discriminator strategy (no dedicated tracking columns):
//   - topics:         match { nomination_id, source: 'ai' }
//   - topic_comments: match { topic_id, author_id: <seederProfileId> }
//   - nomination_updates:   match { podcast_id, x_handle, author_id: <seederProfileId> }
//   - nomination_catalysts: match { podcast_id, x_handle, created_by: <seederProfileId> }
//
// Callers pass whatever set of columns uniquely identifies AI-seeded rows for
// their table — these helpers just apply `.eq()` for each pair.
//
// NOTE: Postgres DELETE returns `count=null` unless `count: 'exact'` is set on
// the builder. Tests and tooling rely on these helpers returning the true row
// count, so configure that explicitly below.

import type { SupabaseClient } from "@supabase/supabase-js";

export async function countAiSeededRows(args: {
  supabase: SupabaseClient;
  table: string;
  match: Record<string, string>;
}): Promise<number> {
  const { supabase, table, match } = args;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q = (supabase.from(table) as any).select("id", { count: "exact", head: true });
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  const { count, error } = await q;
  if (error) throw new Error(`[idempotency] count failed on ${table}: ${error.message}`);
  return count ?? 0;
}

export async function purgeAiSeededRows(args: {
  supabase: SupabaseClient;
  table: string;
  match: Record<string, string>;
}): Promise<number> {
  const { supabase, table, match } = args;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q = (supabase.from(table) as any).delete({ count: "exact" });
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  const { error, count } = await q;
  if (error) throw new Error(`[idempotency] purge failed on ${table}: ${error.message}`);
  return count ?? 0;
}
