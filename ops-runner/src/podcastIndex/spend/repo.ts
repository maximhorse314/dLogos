// ops-runner/src/podcastIndex/spend/repo.ts
// The pipeline_spend door: services/podcastIndex through callService. Reads
// fail closed: when today's spend cannot be read, callService throws and the
// job retries rather than spending blind.
import { callService } from "@/lib/services/callService";
import { countSpendOnDay, recordSpend, spentOnDayUsd, type SpendRow } from "@/services/podcastIndex";
import type { JobLane } from "@/schemas/podcast-index";

export type { SpendRow };

export interface SpendRepo {
  spentTodayUsd(lane: JobLane): Promise<number>;
  record(row: SpendRow): Promise<void>;
  /** Rows recorded today (UTC) for one lane and operation, optionally one unit: the identification cap counts searches. */
  countToday(lane: JobLane, operation: SpendRow["operation"], unit?: SpendRow["unit"]): Promise<number>;
}

export function createSpendRepo(now: () => Date = () => new Date()): SpendRepo {
  return {
    spentTodayUsd: async (lane) => (await callService(spentOnDayUsd, { lane, at: now() })).data,
    record: async (row) => {
      await callService(recordSpend, { row, at: now() });
    },
    countToday: async (lane, operation, unit) => (await callService(countSpendOnDay, { lane, operation, unit, at: now() })).data,
  };
}
