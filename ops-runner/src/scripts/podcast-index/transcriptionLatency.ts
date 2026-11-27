// ops-runner/src/scripts/podcast-index/transcriptionLatency.ts
// P2 gate (spec §11): over the last N hours, for detected episodes of
// transcribed shows: coverage (>= 97%), release -> transcribed p50 (<= 8 min),
// today's spend per lane, and breakdown jobs from the sweep (must be 0).
//   cd ops-runner && DATABASE_URL_POOLER=... npx tsx src/scripts/podcast-index/transcriptionLatency.ts [--hours 48]
import { callService } from "@/lib/services/callService";
import { JOB_LANES } from "@/schemas/podcast-index";
import { countSweepBreakdownJobs, listDetectedEpisodes, spentOnDayUsd } from "@/services/podcastIndex";

type Row = { date_published: string | null; first_seen_at: string | null; transcribed_at: string | null };

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

export function transcriptionGateStats(rows: Row[]) {
  const detected = rows.filter((r) => r.first_seen_at);
  const done = detected.filter((r) => r.transcribed_at && r.date_published);
  const lags = done
    .map((r) => (Date.parse(r.transcribed_at!) - Date.parse(r.date_published!)) / 1000)
    .filter((s) => s >= 0)
    .sort((a, b) => a - b);
  return {
    n: detected.length,
    transcribed: detected.filter((r) => r.transcribed_at).length,
    coverage: detected.length ? detected.filter((r) => r.transcribed_at).length / detected.length : null,
    p50Seconds: lags.length ? percentile(lags, 0.5) : null,
    p95Seconds: lags.length ? percentile(lags, 0.95) : null,
  };
}

async function main(): Promise<void> {
  const i = process.argv.indexOf("--hours");
  const hours = i >= 0 ? Number(process.argv[i + 1]) : 48;
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const { data: rows } = await callService(listDetectedEpisodes, { since, transcribing: true });
  const spend: Record<string, number> = {};
  for (const lane of JOB_LANES) spend[lane] = (await callService(spentOnDayUsd, { lane, at: new Date() })).data;
  const { data: count } = await callService(countSweepBreakdownJobs, { since });
  console.log({ hours, ...transcriptionGateStats(rows), spendTodayUsd: spend, sweepBreakdownJobs: count });
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
