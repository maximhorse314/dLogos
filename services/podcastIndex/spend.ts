import { and, count, eq, sum } from "drizzle-orm";
import type { Db } from "@/db/client";
import { pipelineSpend } from "@/db/schema";
import type { JobLane } from "@/schemas/podcast-index";

/**
 * WHAT THE INDEX PAID (`pipeline_spend`): one row per paid call, summed per UTC day and lane against
 * the lane's cap. `day` is always the UTC day of the call, written here (the column has no default).
 */

export type SpendOperation = "transcribe" | "speakers" | "identify";
export type SpendUnit = "audio_seconds" | "tokens" | "searches";

export interface SpendRow {
  lane: JobLane;
  vendor: string;
  operation: SpendOperation;
  units: number;
  unit: SpendUnit;
  cost_usd: number;
  episode_id: string | null;
}

/** The UTC day of `at`, as the `day` column stores it. */
export function utcDay(at: Date): string {
  return at.toISOString().slice(0, 10);
}

export async function recordSpend(db: Db, { row, at }: { row: SpendRow; at: Date }): Promise<void> {
  await db.insert(pipelineSpend).values({
    day: utcDay(at),
    lane: row.lane,
    vendor: row.vendor,
    operation: row.operation,
    units: String(row.units),
    unit: row.unit,
    costUsd: String(row.cost_usd),
    episodeId: row.episode_id,
  });
}

/** USD spent on one lane on the UTC day of `at`. */
export async function spentOnDayUsd(db: Db, { lane, at }: { lane: JobLane; at: Date }): Promise<number> {
  const [row] = await db
    .select({ total: sum(pipelineSpend.costUsd) })
    .from(pipelineSpend)
    .where(and(eq(pipelineSpend.day, utcDay(at)), eq(pipelineSpend.lane, lane)));
  return Number(row?.total ?? 0);
}

/** Rows recorded on the UTC day of `at` for one lane and operation, optionally one unit (the identification cap counts searches). */
export async function countSpendOnDay(
  db: Db,
  { lane, operation, unit, at }: { lane: JobLane; operation: SpendOperation; unit?: SpendUnit; at: Date },
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(pipelineSpend)
    .where(
      and(
        eq(pipelineSpend.day, utcDay(at)),
        eq(pipelineSpend.lane, lane),
        eq(pipelineSpend.operation, operation),
        unit ? eq(pipelineSpend.unit, unit) : undefined,
      ),
    );
  return Number(row?.n ?? 0);
}
