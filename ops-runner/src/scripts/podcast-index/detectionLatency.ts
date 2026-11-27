// ops-runner/src/scripts/podcast-index/detectionLatency.ts
// P1 gate (spec §11): release -> first_seen_at for realtime shows over N days.
//   cd ops-runner && DATABASE_URL_POOLER=... npx tsx src/scripts/podcast-index/detectionLatency.ts [--days 3]
import { callService } from "@/lib/services/callService";
import { listDetectedEpisodes } from "@/services/podcastIndex";

const NEWS_WINDOW_MS = 7 * 86_400_000;

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

export function detectionLatencyStats(rows: Array<{ date_published: string | null; first_seen_at: string | null }>) {
  const lags = rows
    .filter((r) => r.date_published && r.first_seen_at)
    .map((r) => (Date.parse(r.first_seen_at!) - Date.parse(r.date_published!)) / 1000)
    .filter((s) => s >= 0 && s * 1000 <= NEWS_WINDOW_MS)
    .sort((a, b) => a - b);
  if (lags.length === 0) return { n: 0, p50Seconds: null, p95Seconds: null };
  return { n: lags.length, p50Seconds: percentile(lags, 0.5), p95Seconds: percentile(lags, 0.95) };
}

async function main(): Promise<void> {
  const i = process.argv.indexOf("--days");
  const days = i >= 0 ? Number(process.argv[i + 1]) : 3;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data: rows } = await callService(listDetectedEpisodes, { since, tier: "realtime" });
  console.log(detectionLatencyStats(rows));
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
