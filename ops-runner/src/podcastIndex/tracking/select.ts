// ops-runner/src/podcastIndex/tracking/select.ts
// Pure ranking of the tracked set (spec §9, ruling R1): the 10 pinned shows,
// then the shows fans vote on most, then chart-ranked interview shows.

export type TrackedReason = "manual" | "nominations" | "chart";

export interface ProposalPodcast {
  podcastId: string;
  name: string;
  feedUrl: string | null;
}

export interface ProposalInput {
  pinned: ProposalPodcast[];
  demand: Array<{ podcast: ProposalPodcast; voters: number }>;
  chart: Array<{ podcast: ProposalPodcast; bestPosition: number }>;
  demandSlots: number;
  total: number;
}

export interface TrackedProposal {
  podcastId: string;
  name: string;
  feedUrl: string;
  rank: number;
  reason: TrackedReason;
}

export interface ProposalResult {
  tracked: TrackedProposal[];
  skippedNoFeed: string[];
}

/** iTunes legacy RSS JSON (`/us/rss/toppodcasts/limit=200[/genre=N]/json`) → Apple ids in chart order. */
export function parseAppleChart(json: unknown): number[] {
  const entries = (json as { feed?: { entry?: unknown } } | null)?.feed?.entry;
  if (!Array.isArray(entries)) return [];
  return entries
    .map((e) => Number((e as { id?: { attributes?: Record<string, string> } })?.id?.attributes?.["im:id"]))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** Best (1-based) position of each Apple id across several charts. */
export function bestChartPositions(charts: number[][]): Map<number, number> {
  const best = new Map<number, number>();
  for (const chart of charts) {
    chart.forEach((id, i) => {
      const pos = i + 1;
      const prev = best.get(id);
      if (prev === undefined || pos < prev) best.set(id, pos);
    });
  }
  return best;
}

export function proposeTrackedSet(input: ProposalInput): ProposalResult {
  const tracked: TrackedProposal[] = [];
  const seen = new Set<string>();
  const skippedNoFeed: string[] = [];

  const add = (p: ProposalPodcast, reason: TrackedReason): boolean => {
    if (seen.has(p.podcastId)) return false;
    seen.add(p.podcastId);
    if (!p.feedUrl) {
      skippedNoFeed.push(p.name);
      return false;
    }
    tracked.push({ podcastId: p.podcastId, name: p.name, feedUrl: p.feedUrl, rank: tracked.length + 1, reason });
    return true;
  };

  for (const p of input.pinned) add(p, "manual");

  const demand = [...input.demand].sort(
    (a, b) => b.voters - a.voters || a.podcast.name.localeCompare(b.podcast.name),
  );
  let demandTaken = 0;
  for (const d of demand) {
    if (tracked.length >= input.total || demandTaken >= input.demandSlots) break;
    if (add(d.podcast, "nominations")) demandTaken++;
  }

  const chart = [...input.chart].sort(
    (a, b) => a.bestPosition - b.bestPosition || a.podcast.name.localeCompare(b.podcast.name),
  );
  for (const c of chart) {
    if (tracked.length >= input.total) break;
    add(c.podcast, "chart");
  }

  return { tracked, skippedNoFeed };
}
