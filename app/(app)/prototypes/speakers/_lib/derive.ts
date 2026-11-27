import type {
  Appearance,
  Campaign,
  Clip,
  Fan,
  LiveKind,
  MockLayer,
  Moment,
  RequestedShow,
  ResearchDossier,
  Topic,
} from "./schema";

/** Every figure the page states about the mock layer is computed here, never typed (spec §6). */

export function totalVotes(mock: MockLayer): number {
  return mock.requested.reduce((n, show) => n + show.votes, 0);
}

export function raisedUsd(mock: MockLayer): number {
  return mock.campaigns.reduce((n, c) => n + c.pledgedUsd, 0);
}

const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

/** Shows by votes; ties by id, so the order never reshuffles between renders. */
export function rankShows(shows: RequestedShow[]): RequestedShow[] {
  return [...shows].sort((a, b) => b.votes - a.votes || byId(a, b));
}

export function rankTopics(topics: Topic[]): Topic[] {
  return [...topics].sort((a, b) => b.upvotes - a.upvotes || byId(a, b));
}

/** Fans by the voters they brought, then votes, then the earliest backer. */
export function rankFans(fans: Fan[]): Fan[] {
  return [...fans].sort(
    (a, b) =>
      b.recruited - a.recruited || b.votes - a.votes || a.firstBackedAt.localeCompare(b.firstBackedAt) || byId(a, b),
  );
}

export const FAN_STATUSES = ["Most voters brought", "Earliest backer", "Top pledger", "Most questions"] as const;
export type FanStatus = (typeof FAN_STATUSES)[number];

/** A status belongs to whoever holds the number (integrity.ts keeps each holder unique). */
export function fanStatuses(fans: Fan[]): Map<string, FanStatus[]> {
  const result = new Map<string, FanStatus[]>();
  if (fans.length === 0) return result;
  const maxRecruited = Math.max(...fans.map((f) => f.recruited));
  const maxPledged = Math.max(...fans.map((f) => f.pledgedUsd));
  const maxQuestions = Math.max(...fans.map((f) => f.questions));
  const earliest = fans.map((f) => f.firstBackedAt).sort()[0];
  for (const fan of fans) {
    const statuses: FanStatus[] = [];
    if (fan.recruited === maxRecruited) statuses.push("Most voters brought");
    if (fan.firstBackedAt === earliest) statuses.push("Earliest backer");
    if (maxPledged > 0 && fan.pledgedUsd === maxPledged) statuses.push("Top pledger");
    if (maxQuestions > 0 && fan.questions === maxQuestions) statuses.push("Most questions");
    result.set(fan.id, statuses);
  }
  return result;
}

/** The hero's at-a-glance figures: three from the record and the platform, plus who leads the fans. */
export type Triad = {
  conversations: { count: number; latestShow: string; latestDate: string };
  requested: { shows: number; votes: number; topShow: string };
  causes: { count: number; funded: number; raisedUsd: number; campaigns: number };
  fans: { count: number; top: { id: string; name: string }[]; leader: { name: string; recruited: number } };
};

export function deriveTriad(research: ResearchDossier, mock: MockLayer): Triad {
  const latest = research.appearances[0];
  const top = rankShows(mock.requested)[0];
  // The same ranking the Fans section shows, so the hero and the podium never disagree.
  const fans = rankFans(mock.fans);
  return {
    conversations: { count: research.appearances.length, latestShow: latest.show.name, latestDate: latest.date },
    requested: { shows: mock.requested.length, votes: totalVotes(mock), topShow: top.show.name },
    causes: {
      count: research.causes.length,
      // Only the causes some campaign funds: the Causes section says so of the others.
      funded: research.causes.filter((_, i) => mock.campaigns.some((c) => c.causeIndex === i)).length,
      raisedUsd: raisedUsd(mock),
      campaigns: mock.campaigns.length,
    },
    fans: {
      count: mock.fanCount,
      top: fans.slice(0, 3).map((f) => ({ id: f.id, name: f.name })),
      leader: { name: fans[0].name, recruited: fans[0].recruited },
    },
  };
}

/** An 8-week series as SVG polyline points in a width × height box, inset 2px so the stroke never clips. */
export function sparklinePoints(series: number[], width: number, height: number): string {
  const max = Math.max(1, ...series);
  const step = series.length > 1 ? (width - 4) / (series.length - 1) : 0;
  return series
    .map((v, i) => `${(2 + i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`)
    .join(" ");
}

export type CauseFunding = { campaigns: Campaign[]; raisedUsd: number; goalUsd: number; backers: number };

export function fundingForCause(campaigns: Campaign[], causeIndex: number): CauseFunding {
  const mine = campaigns
    .filter((c) => c.causeIndex === causeIndex)
    .sort((a, b) => b.pledgedUsd - a.pledgedUsd || byId(a, b));
  return {
    campaigns: mine,
    raisedUsd: mine.reduce((n, c) => n + c.pledgedUsd, 0),
    goalUsd: mine.reduce((n, c) => n + c.goalUsd, 0),
    backers: mine.reduce((n, c) => n + c.backers, 0),
  };
}

/** Distinct source URLs behind the dossier: what the research agent read. */
export function sourceCount(research: ResearchDossier): number {
  const urls = new Set<string>();
  for (const a of research.appearances) urls.add(a.source.url);
  for (const c of research.clips) urls.add(c.source.url);
  for (const b of research.briefing.items) urls.add(b.url);
  for (const c of research.causes) {
    urls.add(c.why.source.url);
    for (const g of c.giving) urls.add(g.source.url);
  }
  return urls.size;
}

export type TopMoment = { appearance: Appearance; moment: Moment };

/** One moment per appearance (its first): quoted ones first, newest first within each, at most `limit`. */
export function topMoments(appearances: Appearance[], limit = 4): TopMoment[] {
  const firsts = appearances.flatMap((appearance) =>
    appearance.moments[0] ? [{ appearance, moment: appearance.moments[0] }] : [],
  );
  return [...firsts.filter((m) => m.moment.quote), ...firsts.filter((m) => !m.moment.quote)].slice(0, limit);
}

export type RankedClip = { clip: Clip; shares: number };

/** The real clips with their mock dLogos share counts (by position), most shared first. */
export function rankClips(clips: Clip[], shares: number[]): RankedClip[] {
  return clips
    .map((clip, i) => ({ clip, shares: shares[i] ?? 0 }))
    .sort((a, b) => b.shares - a.shares || byId(a.clip, b.clip));
}

export type LiveLine = {
  id: string;
  kind: LiveKind;
  fan: string;
  show: string | null;
  amountUsd: number | null;
  text: string | null;
  minutesAgo: number;
};

/** The live feed with names resolved, so the client island stays a dumb list. */
export function liveLines(mock: MockLayer): LiveLine[] {
  const fans = new Map(mock.fans.map((f) => [f.id, f.name]));
  const shows = new Map(mock.requested.map((s) => [s.id, s.show.name]));
  return mock.live.map((e) => ({
    id: e.id,
    kind: e.kind,
    fan: fans.get(e.fanId) ?? "A fan",
    show: e.showId ? (shows.get(e.showId) ?? null) : null,
    amountUsd: e.amountUsd,
    text: e.text,
    minutesAgo: e.minutesAgo,
  }));
}

export type LastHour = { total: number; votes: number; pledges: number; questions: number; pledgedUsd: number };

export function lastHour(mock: MockLayer): LastHour {
  const recent = mock.live.filter((e) => e.minutesAgo < 60);
  return {
    total: recent.length,
    votes: recent.filter((e) => e.kind === "vote").length,
    pledges: recent.filter((e) => e.kind === "pledge").length,
    questions: recent.filter((e) => e.kind === "question").length,
    pledgedUsd: recent.reduce((n, e) => n + (e.kind === "pledge" ? (e.amountUsd ?? 0) : 0), 0),
  };
}
