import { STUDIO_TAB_IDS } from "./types";
import type {
  BeneficiaryOption, CampaignMoney, CauseSupportPost, EpisodeRow, FanRow, GuestRequest, GuestStatus,
  HotGuest, ImpactMoment, Integration, IntegrationCategory, MessageStatus, Milestone, PageSection,
  ShareAsset, SocialImpressions, Sponsor, StudioData, StudioTabId, SuggestedGuest, TeamRole, TopicRow,
  TopicTargetKind, ZeitgeistItem, ZeitgeistKind,
} from "./types";

/**
 * Pure studio math — fan scoring, CSV export, milestone ladder resolution,
 * template rendering, section reordering. No React, no DOM, no data imports:
 * unit-tested in isolation (__tests__/studioLogic.test.ts), the same split as
 * the pledge prototype's potLogic.ts and match's deckLogic.ts.
 */

/**
 * Locale is PINNED. An unpinned toLocaleString renders differently on the
 * server than in the browser (the Node default is not the visitor's), which
 * surfaces as a hydration mismatch rather than as a formatting bug.
 */
const LOCALE = "en-US";

export function formatCount(n: number): string {
  return n.toLocaleString(LOCALE);
}

/** "$1,250" for whole dollars, "$12.50" once there are stray cents. */
export function formatUsd(cents: number): string {
  const whole = cents % 100 === 0;
  return (cents / 100).toLocaleString(LOCALE, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}

/**
 * The leaderboard's composite. Weights encode what the host actually cares
 * about: bringing other people in (referrals) outranks showing up yourself
 * (votes), and money counts at face value — a dollar is a point.
 */
export function fanScore(f: FanRow): number {
  return (
    f.votes * 10 +
    f.topics * 15 +
    f.comments * 5 +
    f.shares * 8 +
    f.referrals * 25 +
    f.boostsCents / 100 +
    f.pledgesCents / 100
  );
}

/**
 * Score descending. The id tie-break is load-bearing, not cosmetic: without
 * it, two equal-scoring fans swap places on any unrelated re-render because
 * Array.sort is only stable per-engine-per-input.
 */
export function rankFans(fans: FanRow[]): FanRow[] {
  return [...fans].sort((a, b) => {
    const diff = fanScore(b) - fanScore(a);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}

const CSV_HEADER =
  "name,handle,email,votes,topics,comments,shares,referrals,boosts_usd,pledges_usd,score";

/** Quote only when needed, doubling any inner quote (RFC 4180 style). */
function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Plain decimal dollars — a "$1,250" cell would break every spreadsheet's sum. */
function usdPlain(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function fansToCsv(fans: FanRow[]): string {
  const lines = fans.map((f) => {
    // Aggregate rows stand for many people, so they carry no identity to
    // export — masking here means the export cannot leak what the UI hides.
    const name = f.isAnonymous ? "Anonymous supporter" : f.name;
    const handle = f.isAnonymous ? "" : f.handle ?? "";
    const email = f.isAnonymous ? "" : f.email;
    return [
      csvCell(name),
      csvCell(handle),
      csvCell(email),
      String(f.votes),
      String(f.topics),
      String(f.comments),
      String(f.shares),
      String(f.referrals),
      usdPlain(f.boostsCents),
      usdPlain(f.pledgesCents),
      String(fanScore(f)),
    ].join(",");
  });
  return [CSV_HEADER, ...lines].join("\n");
}

export interface MilestoneProgress {
  current: Milestone | null;
  next: Milestone | null;
  pctToNext: number;
}

/**
 * Where a total sits on the ladder. Progress is measured WITHIN the current
 * rung (previous threshold → next threshold) rather than from zero, so the
 * bar always has motion left in it and each rung feels reachable.
 */
export function milestoneProgress(potCents: number, milestones: Milestone[]): MilestoneProgress {
  if (milestones.length === 0) return { current: null, next: null, pctToNext: 0 };

  const ladder = [...milestones].sort((a, b) => a.thresholdCents - b.thresholdCents);
  let current: Milestone | null = null;
  let next: Milestone | null = null;
  for (const rung of ladder) {
    if (potCents >= rung.thresholdCents) current = rung;
    else {
      next = rung;
      break;
    }
  }
  if (!next) return { current, next: null, pctToNext: 100 };

  const floor = current?.thresholdCents ?? 0;
  const span = next.thresholdCents - floor;
  const pct = span <= 0 ? 100 : Math.round(((potCents - floor) / span) * 100);
  return { current, next, pctToNext: Math.min(100, Math.max(0, pct)) };
}

/**
 * {{token}} substitution. An unknown token is left literal on purpose — a
 * silently blanked token would ship a message with a hole in it, which is
 * worse than one the host can see and fix.
 */
export function renderTemplate(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{(\w+)\}\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : whole
  );
}

/** Immutable reorder; a move off either end is a no-op, not a wrap-around. */
export function moveSection(sections: PageSection[], id: string, dir: -1 | 1): PageSection[] {
  const from = sections.findIndex((s) => s.id === id);
  if (from === -1) return sections;
  const to = from + dir;
  if (to < 0 || to >= sections.length) return sections;

  const next = [...sections];
  const moved = next[from];
  const displaced = next[to];
  if (!moved || !displaced) return sections;
  next[from] = displaced;
  next[to] = moved;
  return next;
}

export function deltaDirection(delta: number): "up" | "down" | "flat" {
  if (delta > 0) return "up";
  if (delta < 0) return "down";
  return "flat";
}

/**
 * The partnership journey. Not a progress bar over a task list — these are
 * outcomes a show reaches, in order, and a founding partner is somewhere on
 * it from day one.
 */
export type JourneyStage =
  | "joined" | "page_live" | "first_campaign" | "first_episode" | "impact_released";

export const JOURNEY_STAGES: JourneyStage[] = [
  "joined", "page_live", "first_campaign", "first_episode", "impact_released",
];

export interface JourneySignals {
  pageCustomized: boolean;
  hasContactedGuest: boolean;
  hasAppearedGuest: boolean;
  releasedCents: number;
}

/**
 * The FURTHEST node reached, not the first gap. Checked in reverse so a show
 * that released money without ever ticking the page-setup box still reads as
 * "Impact distributed" — stalling the band on a skipped early step would tell the
 * host they haven't done something they demonstrably have.
 */
export function deriveJourneyStage(s: JourneySignals): JourneyStage {
  if (s.releasedCents > 0) return "impact_released";
  if (s.hasAppearedGuest) return "first_episode";
  if (s.hasContactedGuest) return "first_campaign";
  if (s.pageCustomized) return "page_live";
  return "joined";
}


/**
 * Display order for the episode list: the pinned episode first, everything
 * else in its existing (reverse-chronological) order.
 *
 * Filter-then-concat rather than a comparator: Array.sort is only stable
 * per-engine-per-input, and a list that silently reshuffled on an unrelated
 * state change would look like a bug in whatever the host just clicked. An
 * unknown id is a no-op, so a stale pin can never drop rows.
 */
export function sortEpisodesForDisplay(episodes: EpisodeRow[], pinnedId: string | null): EpisodeRow[] {
  if (!pinnedId) return [...episodes];
  const pinned = episodes.find((e) => e.id === pinnedId);
  if (!pinned) return [...episodes];
  return [pinned, ...episodes.filter((e) => e.id !== pinnedId)];
}

/**
 * Engagement tier: how far a show's audience has moved from listening to
 * co-creating. Illustrative by construction (the weights are ours, not a
 * measured model), which is why the widget says so on screen.
 */
export interface EngagementTier {
  id: "listening" | "voting" | "shaping" | "cocreating";
  label: string;
  floor: number;
}

export const ENGAGEMENT_TIERS: EngagementTier[] = [
  { id: "listening", label: "Listening", floor: 0 },
  { id: "voting", label: "Voting", floor: 25 },
  { id: "shaping", label: "Shaping", floor: 50 },
  { id: "cocreating", label: "Co-creating", floor: 75 },
];

export interface EngagementSignals {
  votes: number;
  topics: number;
  pledges: number;
  shares: number;
  fans: number;
}

export interface EngagementPart {
  key: "votes" | "topics" | "pledges" | "shares";
  label: string;
  points: number;
}

export interface EngagementBreakdown {
  score: number;
  tier: EngagementTier;
  next: EngagementTier | null;
  pointsToNext: number;
  /** Rows under the meter. Guaranteed to sum to `score` exactly. */
  parts: EngagementPart[];
}

/**
 * Per-100-fan weights. Filing a topic or pledging is rarer and costlier than
 * a vote, so each is worth more per head.
 */
const ENGAGEMENT_WEIGHTS: Array<{ key: EngagementPart["key"]; label: string; weight: number }> = [
  { key: "votes", label: "Votes", weight: 0.9 },
  { key: "pledges", label: "Pledges", weight: 4 },
  { key: "shares", label: "Shares", weight: 2 },
  { key: "topics", label: "Topics and questions", weight: 3 },
];

export function tierForScore(score: number): EngagementTier {
  let current = ENGAGEMENT_TIERS[0] as EngagementTier;
  for (const t of ENGAGEMENT_TIERS) if (score >= t.floor) current = t;
  return current;
}

export function engagementBreakdown(s: EngagementSignals): EngagementBreakdown {
  const per100 = (n: number) => (s.fans > 0 ? (n / s.fans) * 100 : 0);
  const raw = ENGAGEMENT_WEIGHTS.map((w) => ({
    ...w,
    value: per100(s[w.key]) * w.weight,
  }));

  const rawTotal = raw.reduce((n, r) => n + r.value, 0);
  const score = Math.max(0, Math.min(100, Math.round(rawTotal)));

  // Largest-remainder allocation. Rounding each row independently would let
  // the rows disagree with the total printed above them, and a reader who
  // adds the column must find it correct.
  const scaled = rawTotal > 0 ? raw.map((r) => (r.value / rawTotal) * score) : raw.map(() => 0);
  const floors = scaled.map((v) => Math.floor(v));
  let remainder = score - floors.reduce((n, v) => n + v, 0);
  const order = scaled
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  const points = [...floors];
  for (const { i } of order) {
    if (remainder <= 0) break;
    points[i] = (points[i] ?? 0) + 1;
    remainder -= 1;
  }

  const tier = tierForScore(score);
  const next = ENGAGEMENT_TIERS.find((t) => t.floor > score) ?? null;

  return {
    score,
    tier,
    next,
    pointsToNext: next ? next.floor - score : 0,
    parts: raw.map((r, i) => ({ key: r.key, label: r.label, points: points[i] ?? 0 })),
  };
}

/**
 * Simulated natural-language search over the guest pipeline. A short table of
 * canned phrasings, not a model: the studio labels it illustrative rather than
 * implying it understands arbitrary questions.
 */
export interface GuestQuery {
  status: GuestStatus | null;
  text: string;
  /** Human echo of what we understood. null means a plain text search. */
  interpreted: string | null;
}

/**
 * Negations come FIRST. "not contacted" contains "contacted", so a naive
 * ordered scan resolves it to the exact opposite set and shows the host the
 * wrong people with no error to notice.
 */
const QUERY_RULES: Array<{ test: RegExp; status: GuestStatus; interpreted: string }> = [
  { test: /\b(not|never|haven'?t|hasn'?t|no one|nobody)\b[^.]*\bcontact/i, status: "new", interpreted: "Not contacted yet" },
  { test: /\b(new|untouched|unreviewed)\b/i, status: "new", interpreted: "Not contacted yet" },
  { test: /\bcontact(ed|ing)?\b/i, status: "contacted", interpreted: "Contacted" },
  { test: /\b(scheduled|booked|on the calendar)\b/i, status: "scheduled", interpreted: "Scheduled" },
  { test: /\b(appeared|been on|already on the show|aired)\b/i, status: "appeared", interpreted: "Appeared" },
];

export function resolveGuestQuery(raw: string): GuestQuery {
  const text = raw.trim();
  if (!text) return { status: null, text: "", interpreted: null };
  for (const rule of QUERY_RULES) {
    if (rule.test.test(text)) return { status: rule.status, text: "", interpreted: rule.interpreted };
  }
  return { status: null, text, interpreted: null };
}

export function filterGuestRows(guests: GuestRequest[], q: GuestQuery): GuestRequest[] {
  return guests.filter((g) => {
    if (q.status && g.status !== q.status) return false;
    if (!q.text) return true;
    const needle = q.text.toLowerCase();
    return (
      g.name.toLowerCase().includes(needle) ||
      (g.handle ?? "").toLowerCase().includes(needle) ||
      g.bio.toLowerCase().includes(needle)
    );
  });
}

/* ── Pledges v2 ────────────────────────────────────────────────────────── */

/**
 * What a dollar of boost buys, in people. The same estimate fans are shown on
 * the boost slider (lib/boost/constants.ts: "$1 ≈ 100 people"), used flat here
 * rather than that function's super-linear curve, which is defined per boost
 * and cannot be applied to an aggregate without overstating it.
 */
export const BOOST_IMPRESSIONS_PER_DOLLAR = 100;

export function boostImpressions(chargedCents: number): number {
  if (chargedCents <= 0) return 0;
  return Math.round((chargedCents / 100) * BOOST_IMPRESSIONS_PER_DOLLAR);
}

export interface ImpressionRow {
  key: "boost" | "own" | "tagged" | "pages";
  label: string;
  detail: string;
  value: number;
}

/**
 * Where the show's attention came from. Rows are built to SUM to the headline
 * (the caller adds them up rather than being handed a separate total), so a
 * reader who adds the column finds it correct.
 */
export function impressionRows(
  chargedCents: number,
  social: SocialImpressions,
  campaigns: CampaignMoney[]
): ImpressionRow[] {
  const campaignViews = campaigns.reduce((n, c) => n + c.pageViews, 0);
  return [
    {
      key: "boost", label: "Boosted reach",
      detail: `${formatUsd(chargedCents)} of boosts, at about ${BOOST_IMPRESSIONS_PER_DOLLAR} people per dollar`,
      value: boostImpressions(chargedCents),
    },
    {
      key: "own", label: "Your own posts",
      detail: `${formatCount(social.ownPosts)} posts from the show's accounts`,
      value: social.ownImpressions,
    },
    {
      key: "tagged", label: "Posts that tagged you",
      detail: `${formatCount(social.taggedPosts)} posts mentioning the show or a dlogos.xyz link`,
      value: social.taggedImpressions,
    },
    {
      key: "pages", label: "dLogos pages",
      detail: `${formatCount(social.podcastPageViews)} on your show page, ${formatCount(campaignViews)} across nomination pages`,
      value: social.podcastPageViews + campaignViews,
    },
  ];
}

export function totalImpressions(rows: ImpressionRow[]): number {
  return rows.reduce((n, r) => n + r.value, 0);
}

export interface CauseRelease {
  causeId: string;
  cents: number;
}

/**
 * Per-cause totals aggregated from the impact timeline. Deriving them rather
 * than storing them is the point: the cards and the timeline are two views of
 * one array, so they cannot disagree about what was released.
 */
export function releasesByCause(moments: ImpactMoment[]): CauseRelease[] {
  const totals = new Map<string, number>();
  for (const m of moments) {
    for (const r of m.releases) totals.set(r.causeId, (totals.get(r.causeId) ?? 0) + r.cents);
  }
  return Array.from(totals.entries())
    .map(([causeId, cents]) => ({ causeId, cents }))
    .sort((a, b) => (b.cents - a.cents) || a.causeId.localeCompare(b.causeId));
}

export function totalReleased(moments: ImpactMoment[]): number {
  return moments.reduce((n, m) => n + m.releases.reduce((s, r) => s + r.cents, 0), 0);
}

export interface DrivenTotals {
  posts: number;
  visitors: number;
  newFans: number;
  pledgedCents: number;
}

/**
 * What an organisation's posts drove back to the show, optionally narrowed to
 * one campaign. Summed from the rows on screen, so the filter can never leave
 * a total that describes a different set than the list under it.
 */
export function drivenTotals(posts: CauseSupportPost[], campaign: string | null): DrivenTotals {
  const rows = campaign ? posts.filter((p) => p.campaign === campaign) : posts;
  return {
    posts: rows.length,
    visitors: rows.reduce((n, p) => n + p.visitors, 0),
    newFans: rows.reduce((n, p) => n + p.newFans, 0),
    pledgedCents: rows.reduce((n, p) => n + p.pledgedCents, 0),
  };
}

/** Campaign names present in a set of posts, in first-seen order. */
export function campaignsInPosts(posts: CauseSupportPost[]): string[] {
  const seen: string[] = [];
  for (const p of posts) if (!seen.includes(p.campaign)) seen.push(p.campaign);
  return seen;
}

/** Growth steps for a suggested rung, measured off where the ladder already is. */
const SUGGESTED_RUNG_STEPS = [1.25, 1.6, 2.25];

/** Round UP to a figure a host would actually write on a page. */
function roundToCleanCents(cents: number): number {
  const dollars = cents / 100;
  const step = dollars < 2000 ? 100 : dollars < 20000 ? 500 : 2500;
  return Math.ceil(dollars / step) * step * 100;
}

/**
 * Thresholds for the suggested rungs on ONE ladder.
 *
 * Stored figures cannot work here: $15,000 is already crossed on a show-wide
 * ladder holding $48,200, and out of reach on a campaign holding $900. So the
 * suggestion is measured from whichever is higher, the money committed or the
 * top rung already set, and always lands above both.
 */
export function suggestedRungThresholds(
  committedCents: number,
  rungs: Milestone[],
  count: number
): number[] {
  const top = rungs.reduce((n, r) => Math.max(n, r.thresholdCents), 0);
  const base = Math.max(committedCents, top, 100000);
  const out: number[] = [];
  for (let i = 0; i < Math.max(0, count); i++) {
    const step = SUGGESTED_RUNG_STEPS[i % SUGGESTED_RUNG_STEPS.length] as number;
    const growth = 1 + (step - 1) * (Math.floor(i / SUGGESTED_RUNG_STEPS.length) + 1);
    const next = roundToCleanCents(base * growth);
    // Strictly ascending: two suggestions at the same figure would read as a
    // bug in the suggestion, not as two options.
    const prev = out[out.length - 1] ?? 0;
    out.push(next > prev ? next : roundToCleanCents(prev * 1.25));
  }
  return out;
}

/** Rungs belonging to one ladder. `null` is the show-wide ladder, not "any". */
export function milestonesFor(milestones: Milestone[], nominationId: string | null): Milestone[] {
  return milestones
    .filter((m) => m.nominationId === nominationId)
    .sort((a, b) => a.thresholdCents - b.thresholdCents);
}

/**
 * Campaigns still open: their guest has not appeared yet. An appeared guest's
 * ladder has nothing left to unlock, so it belongs in the impact report rather
 * than in the live view.
 */
export function liveCampaigns(campaigns: CampaignMoney[], guests: GuestRequest[]): CampaignMoney[] {
  const status = new Map(guests.map((g) => [g.id, g.status] as const));
  return campaigns
    .filter((c) => status.get(c.guestId) !== "appeared")
    .sort((a, b) => (b.committedCents - a.committedCents) || a.guestId.localeCompare(b.guestId));
}

export function findCampaign(campaigns: CampaignMoney[], nominationId: string | null): CampaignMoney | null {
  if (!nominationId) return null;
  return campaigns.find((c) => c.guestId === nominationId) ?? null;
}

/**
 * The committed total a ladder is measured against: one campaign's own money,
 * or the whole show's. Measuring a nomination's rungs against the show-wide
 * total would mark rungs crossed that its backers never funded.
 */
export function committedForLadder(
  nominationId: string | null,
  campaigns: CampaignMoney[],
  showWideCents: number
): number {
  const c = findCampaign(campaigns, nominationId);
  return c ? c.committedCents : showWideCents;
}

/* ── Topics & questions v2 ─────────────────────────────────────────────── */

export type TopicTargetFilter = "all" | TopicTargetKind;

export const TOPIC_TARGET_FILTERS: Array<{ id: TopicTargetFilter; label: string }> = [
  { id: "all", label: "Everything" },
  { id: "host", label: "For you to answer" },
  { id: "guest", label: "For a guest" },
  { id: "nomination", label: "For a nomination" },
];

/** The row's own label. Names the guest, because "for a guest" alone is useless. */
export function topicTargetLabel(t: TopicRow): string {
  if (t.target.kind === "host") return "For you to answer";
  if (t.target.kind === "guest") return `Ask ${t.target.name ?? "the guest"}`;
  return `${t.target.name ?? "Open"} nomination`;
}

export function matchesTopicTarget(t: TopicRow, f: TopicTargetFilter): boolean {
  return f === "all" || t.target.kind === f;
}

/**
 * Free-text search over the question, the guest it names and the people
 * discussing it, so searching a fan's name finds what they are arguing about.
 */
export function searchTopics(topics: TopicRow[], raw: string): TopicRow[] {
  const needle = raw.trim().toLowerCase();
  if (!needle) return topics;
  return topics.filter((t) =>
    t.text.toLowerCase().includes(needle) ||
    (t.guestName ?? "").toLowerCase().includes(needle) ||
    (t.target.name ?? "").toLowerCase().includes(needle) ||
    t.voters.some((v) => v.toLowerCase().includes(needle)) ||
    t.discussion.some((c) => c.author.toLowerCase().includes(needle) || c.text.toLowerCase().includes(needle))
  );
}

/**
 * The campaign's shortlist: questions only, hidden rows excluded, ranked by
 * upvotes. The id tie-break keeps the list stable when two questions draw,
 * for the same reason rankFans has one.
 */
export function topQuestionsByVotes(topics: TopicRow[], n: number): TopicRow[] {
  return topics
    .filter((t) => t.type === "question" && t.state !== "hidden")
    .sort((a, b) => (b.upvotes - a.upvotes) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, n));
}

/* ── Episodes v2: what transcription costs, and what engagement takes off ── */

/** Demo rate. Stated on screen next to every figure derived from it. */
export const TRANSCRIPTION_RATE_PER_HOUR_CENTS = 600;

/** The incentive: an audience that shapes the show makes the tools cheaper. */
export const TIER_DISCOUNT_PCT: Record<EngagementTier["id"], number> = {
  listening: 0,
  voting: 10,
  shaping: 20,
  cocreating: 30,
};

/**
 * "2h 04m" / "44m" / "1h 6m" → minutes. Returns 0 rather than NaN for anything
 * it cannot read: one odd row must not poison an average.
 */
export function parseDurationMinutes(duration: string): number {
  const hours = /(\d+)\s*h/i.exec(duration);
  const mins = /(\d+)\s*m(?!s)/i.exec(duration);
  const h = hours ? Number(hours[1]) : 0;
  const m = mins ? Number(mins[1]) : 0;
  const total = h * 60 + m;
  return Number.isFinite(total) ? total : 0;
}

export function totalRuntimeMinutes(episodes: EpisodeRow[]): number {
  return episodes.reduce((n, e) => n + parseDurationMinutes(e.duration), 0);
}

export function averageRuntimeMinutes(episodes: EpisodeRow[]): number {
  if (episodes.length === 0) return 0;
  return Math.round(totalRuntimeMinutes(episodes) / episodes.length);
}

export interface TranscriptionQuote {
  listCents: number;
  discountCents: number;
  payCents: number;
}

/**
 * What a run of audio costs to transcribe, before and after the engagement
 * discount. `list = discount + pay` EXACTLY, because the card prints all three
 * and a reader who subtracts must find it correct.
 */
export function transcriptionQuote(minutes: number, discountPct: number): TranscriptionQuote {
  const listCents = Math.max(0, Math.round((minutes / 60) * TRANSCRIPTION_RATE_PER_HOUR_CENTS));
  const pct = Math.min(100, Math.max(0, discountPct));
  const discountCents = Math.round((listCents * pct) / 100);
  return { listCents, discountCents, payCents: listCents - discountCents };
}

/* ── Sponsors v2: the pitch, built from the studio's own figures ───────── */

export interface AssetBlock {
  id: string;
  label: string;
  body: string;
}

/**
 * What a host sends a sponsor to explain the shape of a campaign. Derived from
 * the studio's own numbers rather than written into data.ts, so an asset can
 * never quote a figure the rest of the page has moved past.
 */
export function sponsorAssetBlocks(data: StudioData): AssetBlock[] {
  const votes = data.guests.reduce((n, g) => n + g.votes, 0);
  const open = data.guests.filter((g) => g.status !== "appeared").length;
  return [
    {
      id: "as-shape",
      label: "What a campaign is",
      body: `${data.podcast.name} picks its guests in public. ${formatCount(open)} requests are open right now, and ${formatCount(votes)} votes have been cast across them. A sponsor arrives before the conversation, not after it.`,
    },
    {
      id: "as-numbers",
      label: "The numbers",
      body: `${formatCount(data.totalFans)} fans. ${formatCount(data.pledges.backers)} of them have put money behind a request: ${formatUsd(data.pledges.committedCents)} committed, charged only if the episode happens.`,
    },
    {
      id: "as-ask",
      label: "The ask",
      body: `Back one request end to end. Your name sits on the campaign page while it runs, in the episode when it happens, and in the impact report afterwards. ${formatUsd(data.pledges.releasedCents)} has already been distributed to the causes this show funds.`,
    },
  ];
}

/* ── Sponsors v3: the terms of a deal ──────────────────────────────────── */

/**
 * dLogos's cut, in percent. ONE number for the whole product: the same fee the
 * Pledges tab lists on every receipt, applied to sponsorship booked through the
 * studio. Two different platform rates would read as two different products.
 */
export const PLATFORM_FEE_PCT = 5;

export interface DealSplit {
  grossCents: number;
  platformCents: number;
  showCents: number;
}

/**
 * Gross, the platform's share, and what the show keeps. `platform + show ===
 * gross` EXACTLY, because the card prints all three and a reader who subtracts
 * has to find it correct (g65). The show's half is the remainder rather than a
 * second rounding, which is what makes that hold at any percentage.
 */
export function dealSplit(grossCents: number, feePct: number): DealSplit {
  const gross = Math.max(0, Math.round(grossCents));
  const pct = Math.min(100, Math.max(0, feePct));
  const platformCents = Math.round((gross * pct) / 100);
  return { grossCents: gross, platformCents, showCents: gross - platformCents };
}

/**
 * Where a sponsorship runs, from the surface's own name. The studio stores
 * surfaces as strings (the podcast page, or a nomination by name), so this is
 * the one place that decides which of the two a string is.
 */
export const PODCAST_SURFACE_LABEL = "Podcast page";

export function surfaceKind(surface: string): "podcast" | "nomination" {
  return surface === PODCAST_SURFACE_LABEL ? "podcast" : "nomination";
}

/** Sponsors first by standing, then by money: signed, wanted, finished. */
const SPONSOR_STATUS_ORDER: Record<Sponsor["status"], number> = { active: 0, desired: 1, ended: 2 };

export function sortSponsors(list: Sponsor[]): Sponsor[] {
  return [...list].sort((a, b) => {
    const s = SPONSOR_STATUS_ORDER[a.status] - SPONSOR_STATUS_ORDER[b.status];
    if (s !== 0) return s;
    return (b.deal?.grossCents ?? 0) - (a.deal?.grossCents ?? 0) || a.id.localeCompare(b.id);
  });
}

/* ── Zeitgeist ─────────────────────────────────────────────────────────── */

export const ZEITGEIST_KIND_LABEL: Record<ZeitgeistKind, string> = {
  event: "Event",
  guest_news: "Someone you want, in the news",
  crisis: "Crisis",
  book: "Book or award",
  research: "New research",
  debate: "Live argument",
};

/**
 * Most relevant first. The id tie-break is the same rule rankFans follows: two
 * items scoring the same must not swap places on an unrelated re-render.
 */
export function rankZeitgeist(items: ZeitgeistItem[]): ZeitgeistItem[] {
  return [...items].sort((a, b) => (b.relevance - a.relevance) || a.id.localeCompare(b.id));
}

/* ── Overview: the smaller-show read ───────────────────────────────────── */

export type StudioFocusMode = "default" | "smaller";

export type OverviewBlock = "stats" | "impressions" | "focus" | "zeitgeist" | "activity" | "setup";

/**
 * What Overview leads with.
 *
 * A big show opens on what its audience did overnight. A smaller one has less
 * of that and more to gain from who it could reach and what it could respond
 * to, so the reach band takes the lead slot and live activity drops below it,
 * collapsed. Same data either way: this is a weighting, not a second dataset.
 */
export function overviewBlocks(mode: StudioFocusMode): OverviewBlock[] {
  if (mode === "smaller") return ["stats", "focus", "zeitgeist", "activity", "impressions", "setup"];
  return ["stats", "impressions", "focus", "setup"];
}

export interface ReachPick {
  id: string;
  name: string;
  heat: number;
  heatMove: number;
  reason: string;
  /** Platform-wide votes, when the same name is in demand across dLogos. */
  platformVotes: number | null;
}

/**
 * Who is worth a campaign on a show this size, ranked by our own heat score.
 * A suggestion that the WHOLE platform is asking for carries that figure too,
 * because "wanted here" and "wanted everywhere" are different arguments and
 * the second one is the stronger of the two.
 */
export function reachGuestPicks(
  suggested: SuggestedGuest[],
  hot: HotGuest[],
  limit: number
): ReachPick[] {
  const platform = new Map(hot.map((h) => [h.name, h.votes] as const));
  return [...suggested]
    .sort((a, b) => (b.heat - a.heat) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit))
    .map((s) => ({
      id: s.id,
      name: s.name,
      heat: s.heat,
      heatMove: s.heatMove,
      reason: s.whyNow[0]?.text ?? s.bio,
      platformVotes: platform.get(s.name) ?? null,
    }));
}

/** What a campaign on this show has drawn, on average. Derived, never stored. */
export function averageCampaignPageViews(campaigns: CampaignMoney[]): number {
  if (campaigns.length === 0) return 0;
  return Math.round(campaigns.reduce((n, c) => n + c.pageViews, 0) / campaigns.length);
}

/* ── Settings ──────────────────────────────────────────────────────────── */

export interface StudioSetting {
  id: string;
  label: string;
  /** What it would do. Named, so a switch is never abstract. */
  detail: string;
  defaultOn: boolean;
}

export interface StudioSettingGroup {
  id: string;
  label: string;
  note: string;
  items: StudioSetting[];
}

/**
 * The switches a host expects to find, with what each one would do written
 * next to it. Nothing here is enforced in the prototype, which the tab says on
 * screen rather than implying otherwise by looking functional.
 */
export const STUDIO_SETTING_GROUPS: StudioSettingGroup[] = [
  {
    id: "notifications",
    label: "What reaches you",
    note: "Applies to your own inbox. Your team keeps their own settings.",
    items: [
      { id: "set-new-request", label: "A new guest request opens", detail: "One email the first time a name appears on your board.", defaultOn: true },
      { id: "set-milestone", label: "A campaign crosses a milestone", detail: "Sent the moment a rung is reached, with the wording to post.", defaultOn: true },
      { id: "set-sponsor", label: "A sponsor proposal arrives", detail: "Inbound offers on your open requests.", defaultOn: true },
      { id: "set-digest", label: "Weekly digest", detail: "Monday, one message: votes, questions, pledges and what moved.", defaultOn: false },
    ],
  },
  {
    id: "team",
    label: "Team defaults",
    note: "What a new teammate starts with. Per-person access stays on their own row.",
    items: [
      { id: "set-team-fans", label: "New teammates can see fan emails", detail: "Off means the CSV export and the email column stay with the owner.", defaultOn: false },
      { id: "set-team-money", label: "New teammates can see money", detail: "Pledges, boosts and sponsorship terms.", defaultOn: false },
      { id: "set-team-publish", label: "New teammates can publish to your page", detail: "Feature an episode, feature a question, change the layout.", defaultOn: true },
    ],
  },
  {
    id: "page",
    label: "Page defaults",
    note: "How a new campaign page starts. Each page can still be changed on its own.",
    items: [
      { id: "set-page-questions", label: "Show fan questions on a new request", detail: "The questions block appears as soon as the request opens.", defaultOn: true },
      { id: "set-page-backers", label: "Name backers on the page", detail: "Anyone who pledges can still choose to stay anonymous.", defaultOn: true },
      { id: "set-page-sponsor", label: "Show the sponsor on the campaign page", detail: "Their name sits under the request while it runs.", defaultOn: true },
    ],
  },
];

export function defaultStudioSettings(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const g of STUDIO_SETTING_GROUPS) for (const s of g.items) out[s.id] = s.defaultOn;
  return out;
}

/* ── Notifications: who an outbound message goes to ────────────────────── */

export interface PushAudience {
  id: string;
  label: string;
  count: number;
  /** What makes someone a member. Stated so a count is never just a number. */
  definition: string;
}

/**
 * The audiences a host can push to, DERIVED so a count can never drift from
 * the rest of the studio: everyone, everyone who has put money behind a
 * request, and the voters of one nomination.
 */
export function pushAudiences(
  totalFans: number,
  backers: number,
  guests: GuestRequest[]
): PushAudience[] {
  return [
    { id: "all", label: "All fans", count: totalFans, definition: "Everyone following the show on dLogos." },
    { id: "backers", label: "Backers", count: backers, definition: "Everyone who has pledged or boosted at least once." },
    ...[...guests]
      .sort((a, b) => b.votes - a.votes)
      .slice(0, 3)
      .map((g) => ({
        id: `voters-${g.id}`,
        label: `Voters: ${g.name}`,
        count: g.votes,
        definition: `Everyone who voted for the ${g.name} request.`,
      })),
  ];
}

/* ── The tab strip: what fits, and what folds away ─────────────────────── */

/**
 * The strip carries twelve tabs, which is more than fits on a laptop without
 * a scroll nobody discovers. The first five are the daily ones and stay put;
 * the rest fold behind one control.
 *
 * The split is an INDEX into STUDIO_TAB_IDS rather than a second list, so
 * adding a tab cannot leave it out of both halves.
 */
export const PRIMARY_TAB_COUNT = 5;

export const PRIMARY_TAB_IDS: StudioTabId[] = STUDIO_TAB_IDS.slice(0, PRIMARY_TAB_COUNT);
export const OVERFLOW_TAB_IDS: StudioTabId[] = STUDIO_TAB_IDS.slice(PRIMARY_TAB_COUNT);

export function isOverflowTab(id: StudioTabId): boolean {
  return OVERFLOW_TAB_IDS.includes(id);
}

/* ── Team permissions ──────────────────────────────────────────────────── */

export interface PermissionGroup {
  id: string;
  label: string;
  /** What the group actually unlocks. Named, so a toggle is never abstract. */
  tabs: StudioTabId[];
}

/**
 * Every tab grouped into five jobs, and each appears in EXACTLY one group
 * (asserted in the tests): a tab in two groups would make revoking access
 * depend on which toggle you found first, and a tab in none would be silently
 * ungoverned.
 */
export const PERMISSION_GROUPS: PermissionGroup[] = [
  { id: "booking", label: "Booking", tabs: ["guests", "topics", "zeitgeist"] },
  { id: "audience", label: "Audience", tabs: ["fans", "notifications"] },
  { id: "money", label: "Money", tabs: ["pledges", "sponsors"] },
  { id: "publishing", label: "Publishing", tabs: ["episodes", "page", "amplify"] },
  { id: "setup", label: "Setup", tabs: ["overview", "network", "integrations", "settings"] },
];

/**
 * What a role starts with. An Owner reaches everything; a Producer runs the
 * show but not the money; an Editor touches what gets published and nothing
 * else. These are DEFAULTS, not limits: the toggles are the authority.
 */
export function defaultAreasForRole(role: TeamRole): string[] {
  if (role === "Owner") return PERMISSION_GROUPS.map((g) => g.id);
  if (role === "Producer") return ["booking", "audience", "publishing", "setup"];
  return ["publishing"];
}

export function permissionGroupLabels(areas: string[]): string[] {
  return PERMISSION_GROUPS.filter((g) => areas.includes(g.id)).map((g) => g.label);
}

/* ── Integrations ──────────────────────────────────────────────────────── */

export const INTEGRATION_CATEGORIES: IntegrationCategory[] = [
  "Hosting", "Listening", "Social", "Outreach", "Records",
];

export interface IntegrationGroup {
  category: IntegrationCategory;
  items: Integration[];
}

/**
 * Grouped in a fixed order, and EMPTY GROUPS ARE DROPPED: a category heading
 * with nothing under it reads as a failed load rather than as a category the
 * show does not use.
 */
export function integrationsByCategory(list: Integration[]): IntegrationGroup[] {
  return INTEGRATION_CATEGORIES
    .map((category) => ({ category, items: list.filter((i) => i.category === category) }))
    .filter((g) => g.items.length > 0);
}

/* ── The beneficiary directory ─────────────────────────────────────────── */

/**
 * Search over the causes a host can adopt. Anything already on their list is
 * removed rather than shown greyed out: an org you cannot pick is not a result.
 * An empty query returns the whole directory, so the field opens onto choices
 * instead of onto nothing.
 */
export function searchBeneficiaries(
  directory: BeneficiaryOption[],
  query: string,
  takenNames: string[]
): BeneficiaryOption[] {
  const taken = new Set(takenNames.map((n) => n.toLowerCase()));
  const needle = query.trim().toLowerCase();
  return directory.filter((o) => {
    if (taken.has(o.name.toLowerCase())) return false;
    if (!needle) return true;
    return o.name.toLowerCase().includes(needle) || o.mission.toLowerCase().includes(needle);
  });
}

/* ── The suggested-messages deck ───────────────────────────────────────── */

/**
 * A skip is a decision, not a delete. Every suggestion keeps a status so the
 * recovery list can show all three states and put a skipped one back.
 */
export function messageStatus(
  id: string,
  scheduledIds: string[],
  skippedIds: string[]
): MessageStatus {
  if (scheduledIds.includes(id)) return "scheduled";
  if (skippedIds.includes(id)) return "skipped";
  return "pending";
}

/* ── The fan table ─────────────────────────────────────────────────────── */

/** Rows shown before "Show more". Ten is a screen; twelve is a scroll. */
export const FAN_TABLE_PAGE = 10;

export function visibleFanRows<T>(rows: T[], expanded: boolean, cap = FAN_TABLE_PAGE): T[] {
  return expanded ? rows : rows.slice(0, cap);
}

/* ── The request trend chart ───────────────────────────────────────────── */

export interface TrendPoint {
  index: number;
  label: string;
  votes: number;
  questions: number;
}

/**
 * Two series on one axis of time. Length is the SHORTER of the two, so a data
 * row with mismatched arrays plots fewer weeks rather than plotting undefined
 * as zero and inventing a crash in demand.
 */
export function trendPoints(votes: number[], questions: number[]): TrendPoint[] {
  const n = Math.min(votes.length, questions.length);
  const out: TrendPoint[] = [];
  for (let i = 0; i < n; i++) {
    const weeksAgo = n - 1 - i;
    out.push({
      index: i,
      label: weeksAgo === 0 ? "This week" : weeksAgo === 1 ? "Last week" : `${weeksAgo} weeks ago`,
      votes: votes[i] ?? 0,
      questions: questions[i] ?? 0,
    });
  }
  return out;
}

/* ── Page views, broken out ────────────────────────────────────────────── */

export interface PageViewRow {
  key: string;
  label: string;
  value: number;
}

/**
 * The pages row of the impressions table, opened up. Built from the SAME two
 * inputs impressionRows uses, so the parts sum to the row above them exactly
 * (asserted in the tests) rather than to a figure kept in step by hand.
 */
export function pageViewRows(social: SocialImpressions, campaigns: CampaignMoney[]): PageViewRow[] {
  return [
    { key: "podcast", label: "Your show page", value: social.podcastPageViews },
    ...[...campaigns]
      .sort((a, b) => (b.pageViews - a.pageViews) || a.guestId.localeCompare(b.guestId))
      .map((c) => ({ key: c.guestId, label: `${c.guestName} nomination page`, value: c.pageViews })),
  ];
}

/* ── The go-to-market plan ─────────────────────────────────────────────── */

/**
 * The plan appears once a request is MOVING and before the episode exists:
 * contacted, scheduled, or opened by the host. On a new request there is
 * nothing to promote yet, and on one that has appeared the run-up is over.
 */
export function showsGtmPlan(status: GuestStatus, hostStarted: boolean): boolean {
  if (status === "appeared") return false;
  return hostStarted || status === "contacted" || status === "scheduled";
}

/**
 * Simulated "regenerate with AI": splices the host's fresh input into the
 * template in one of three positions. Canned by design, and labeled as such in
 * the UI. The input must SHOW UP in the output, otherwise the button would
 * look like it ignored what the host typed.
 */
const REGEN_VARIANTS = 3;

export function regenerateOutreach(body: string, freshInput: string, variant: number): string {
  const note = freshInput.trim();
  if (!note) return body;

  const slot = ((variant % REGEN_VARIANTS) + REGEN_VARIANTS) % REGEN_VARIANTS;
  const paras = body.split("\n\n");

  if (slot === 0) {
    // After the opening: reads as the reason for writing.
    return [paras[0], `One more thing: ${note}.`, ...paras.slice(1)].join("\n\n");
  }
  if (slot === 1) {
    // Before the sign-off: reads as the closing nudge.
    const last = paras.length - 1;
    return [...paras.slice(0, last), `Worth adding: ${note}.`, paras[last]].join("\n\n");
  }
  // Up front as the hook. A lead-in rather than capitalising the note itself:
  // the host's words must survive verbatim, or the button looks like it
  // rewrote them.
  return [`I'm writing because ${note}.`, ...paras].join("\n\n");
}

/**
 * Angles the studio can offer when the host types nothing. Every one is a fact
 * the rest of the studio already shows, so an empty regenerate produces a real
 * variant rather than filler.
 */
export const CANNED_OUTREACH_ANGLES = [
  "the questions came from listeners, not from me",
  "your name has sat at the top of that board for three straight weeks",
  "the whole list is public, so you can see exactly who asked",
];

/**
 * What the Regenerate button runs. The host's own line is OPTIONAL: with one,
 * it is spliced in verbatim; without one, a canned angle takes its place. The
 * button refusing an empty field was the v2 bug — a field labeled optional
 * that blocks the action is worse than no field.
 */
export function outreachVariant(body: string, freshInput: string, variant: number): string {
  const note = freshInput.trim();
  if (note) return regenerateOutreach(body, note, variant);
  const i = ((variant % CANNED_OUTREACH_ANGLES.length) + CANNED_OUTREACH_ANGLES.length)
    % CANNED_OUTREACH_ANGLES.length;
  return regenerateOutreach(body, CANNED_OUTREACH_ANGLES[i] as string, variant);
}

/**
 * The share-kit equivalent. The pool is the asset's own body plus its written
 * variants, so "generate" cycles real alternatives rather than mangling one
 * string; an idea typed by the host is prepended verbatim.
 *
 * A one-line asset (a bio line carrying a URL) gets the idea on the same line;
 * anything with paragraphs gets it as its own opening line.
 */
export function shareVariant(asset: ShareAsset, idea: string, variant: number): string {
  const pool = [asset.body, ...asset.variants];
  const n = pool.length;
  const pick = pool[(((variant % n) + n) % n)] as string;
  const note = idea.trim().replace(/[.\s]+$/, "");
  if (!note) return pick;
  return pick.includes("\n") ? `${note}.\n\n${pick}` : `${note}. ${pick}`;
}

/* ── Studio search ─────────────────────────────────────────────────────── */

export type SearchGroupId = "guests" | "fans" | "topics" | "episodes" | "sponsors";

export interface SearchHit {
  id: string;
  group: SearchGroupId;
  /** The row's own id, so the caller can open the drawer it belongs to. */
  targetId: string;
  label: string;
  detail: string;
  tab: StudioTabId;
}

export interface SearchGroup {
  id: SearchGroupId;
  label: string;
  hits: SearchHit[];
}

export interface SearchIndex {
  guests: GuestRequest[];
  fans: FanRow[];
  topics: TopicRow[];
  episodes: EpisodeRow[];
  sponsors: Sponsor[];
}

/** Hits per group. Five is a glance; the whole board is a tab. */
export const SEARCH_GROUP_LIMIT = 5;

const SEARCH_GROUP_LABEL: Record<SearchGroupId, string> = {
  guests: "Guest requests",
  fans: "Fans",
  topics: "Topics and questions",
  episodes: "Episodes",
  sponsors: "Sponsors",
};

/** Searches worth offering before anything is typed. Each one has rows behind it. */
export const RECOMMENDED_SEARCHES = ["Suster", "Spiegel", "Nortman", "seed", "Rivian"];

function hitsFor(needle: string, index: SearchIndex): SearchHit[] {
  const q = needle;
  const has = (...fields: Array<string | null | undefined>) =>
    fields.some((f) => (f ?? "").toLowerCase().includes(q));

  const guests: SearchHit[] = index.guests
    .filter((g) => has(g.name, g.handle, g.bio, g.status))
    .map((g) => ({
      id: `s-g-${g.id}`, group: "guests" as const, targetId: g.id, label: g.name,
      detail: `${formatCount(g.votes)} votes · ${g.status}`, tab: "guests" as const,
    }));

  // An aggregate row stands for many people and has no drawer worth opening,
  // so it is not a result even when its label matches.
  const fans: SearchHit[] = index.fans
    .filter((f) => !f.isAnonymous && has(f.name, f.handle, f.email))
    .map((f) => ({
      id: `s-f-${f.id}`, group: "fans" as const, targetId: f.id, label: f.name,
      detail: `${formatCount(f.votes)} votes · ${formatUsd(f.pledgesCents)} pledged`, tab: "fans" as const,
    }));

  const topics: SearchHit[] = index.topics
    .filter((t) => has(t.text, t.guestName, t.target.name))
    .map((t) => ({
      id: `s-t-${t.id}`, group: "topics" as const, targetId: t.id, label: t.text,
      detail: `${formatCount(t.upvotes)} upvotes · ${topicTargetLabel(t)}`, tab: "topics" as const,
    }));

  const episodes: SearchHit[] = index.episodes
    .filter((e) => has(e.title, e.guestName))
    .map((e) => ({
      id: `s-e-${e.id}`, group: "episodes" as const, targetId: e.id, label: e.title,
      detail: `${e.dateLabel} · ${e.duration}`, tab: "episodes" as const,
    }));

  const sponsors: SearchHit[] = index.sponsors
    .filter((s) => has(s.name, s.category, s.notes) || s.surfaces.some((x) => has(x)))
    .map((s) => ({
      id: `s-s-${s.id}`, group: "sponsors" as const, targetId: s.id, label: s.name,
      detail: `${s.category} · ${s.status === "active" ? "active" : s.status === "ended" ? "finished" : "wanted"}`,
      tab: "sponsors" as const,
    }));

  return [...guests, ...fans, ...topics, ...episodes, ...sponsors];
}

/**
 * One query across everything the studio holds, grouped by what it found.
 *
 * EMPTY GROUPS ARE DROPPED rather than rendered with a zero: five headings over
 * one result reads as a broken search. An empty query returns nothing at all,
 * which is what makes the recommended and recent lists the field's first state.
 */
export function searchStudio(raw: string, index: SearchIndex, limit = SEARCH_GROUP_LIMIT): SearchGroup[] {
  const needle = raw.trim().toLowerCase();
  if (needle.length < 2) return [];
  const all = hitsFor(needle, index);
  const order: SearchGroupId[] = ["guests", "fans", "topics", "episodes", "sponsors"];
  return order
    .map((id) => ({
      id,
      label: SEARCH_GROUP_LABEL[id],
      hits: all.filter((h) => h.group === id).slice(0, Math.max(0, limit)),
    }))
    .filter((g) => g.hits.length > 0);
}

export function countHits(groups: SearchGroup[]): number {
  return groups.reduce((n, g) => n + g.hits.length, 0);
}

/** Most recent first, no duplicates, capped. A history that grows forever is a list, not a memory. */
export const RECENT_SEARCH_CAP = 5;

export function pushRecentSearch(list: string[], query: string, cap = RECENT_SEARCH_CAP): string[] {
  const clean = query.trim();
  if (!clean) return list;
  return [clean, ...list.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, cap);
}

/* ── The voice layer ───────────────────────────────────────────────────── */

export interface VoiceAnswer {
  id: string;
  /** The question as the studio understood it. */
  question: string;
  answer: string;
  /** Where to go to check it. null when the answer has no single home. */
  tab: StudioTabId | null;
}

interface VoiceRule {
  id: string;
  question: string;
  test: RegExp;
  resolve: (data: StudioData, guests: GuestRequest[]) => { answer: string; tab: StudioTabId | null };
}

/**
 * Every answer is COMPUTED from the studio's own rows, never written out. The
 * point of a voice layer over a demo is that the numbers it says are the
 * numbers on the screen behind it; a canned sentence with a canned figure would
 * be the one thing that makes the whole surface untrustworthy.
 *
 * The matching is a short table of phrasings, not a model, and the panel says
 * so on screen.
 */
const VOICE_RULES: VoiceRule[] = [
  {
    id: "vq-pledged",
    question: "How much is pledged?",
    test: /\b(pledg|committed|how much money|raised)/i,
    resolve: (d) => ({
      answer: `${formatUsd(d.pledges.committedCents)} pledged by ${formatCount(d.pledges.backers)} backers, charged only if the episode happens. ${formatUsd(d.pledges.chargedCents)} of boosts is already charged, and ${formatUsd(d.pledges.releasedCents)} has been distributed to causes.`,
      tab: "pledges",
    }),
  },
  {
    id: "vq-reach-out",
    question: "Who should I reach out to next?",
    test: /\b(reach out|contact|who next|next guest|book)\b/i,
    resolve: (d, guests) => {
      const waiting = [...guests]
        .filter((g) => g.status === "new")
        .sort((a, b) => (b.votes - a.votes) || a.id.localeCompare(b.id));
      const top = waiting[0];
      if (!top) {
        return { answer: "Nobody is waiting. Every request on your board has been contacted at least once.", tab: "guests" };
      }
      return {
        answer: `${top.name}. ${formatCount(top.votes)} votes, ${formatCount(top.votesThisWeek)} of them this week, and nobody has written yet. ${formatCount(waiting.length)} requests are waiting on a first message.`,
        tab: "guests",
      };
    },
  },
  {
    id: "vq-week",
    question: "What changed this week?",
    test: /\b(this week|changed|last 7|seven days|recent)\b/i,
    resolve: (d) => {
      const w = d.stats["7d"];
      return {
        answer: `${formatCount(w.votes)} votes, up ${formatCount(w.votesDelta)} on the week before. ${formatCount(w.newFans)} new fans, ${formatCount(w.topicsFiled)} questions filed, and ${formatUsd(w.pledgedCents)} pledged.`,
        tab: "overview",
      };
    },
  },
  {
    id: "vq-engagement",
    question: "How engaged is my audience?",
    test: /\b(engage|tier|audience score|how active)/i,
    resolve: (d) => {
      const w = d.stats["90d"];
      const e = engagementBreakdown({
        votes: w.votes, topics: w.topicsFiled, pledges: d.pledges.backers,
        shares: w.shares, fans: d.totalFans,
      });
      const next = e.next ? ` ${formatCount(e.pointsToNext)} points reaches ${e.next.label}.` : " That is the top tier.";
      return { answer: `${e.tier.label}, scoring ${formatCount(e.score)} of 100 over 90 days.${next}`, tab: "overview" };
    },
  },
  {
    id: "vq-requests",
    question: "How many requests are open?",
    test: /\b(open request|how many request|board|nomination)/i,
    resolve: (d, guests) => {
      const open = guests.filter((g) => g.status !== "appeared");
      const votes = guests.reduce((n, g) => n + g.votes, 0);
      return {
        answer: `${formatCount(open.length)} of ${formatCount(guests.length)} requests are still open, carrying ${formatCount(votes)} votes between them.`,
        tab: "guests",
      };
    },
  },
  {
    id: "vq-sponsors",
    question: "What are my sponsorships worth?",
    test: /\b(sponsor|brand|deal|revenue)/i,
    resolve: (d) => {
      const withDeals = d.sponsors.filter((s) => s.deal);
      const gross = withDeals.reduce((n, s) => n + (s.deal?.grossCents ?? 0), 0);
      const kept = withDeals.reduce((n, s) => n + dealSplit(s.deal?.grossCents ?? 0, s.deal?.feePct ?? 0).showCents, 0);
      return {
        answer: `${formatUsd(gross)} across ${formatCount(withDeals.length)} sponsorships, of which you keep ${formatUsd(kept)} after the ${PLATFORM_FEE_PCT}% platform fee. ${formatCount(d.sponsorProposals.length)} proposals are waiting on an answer.`,
        tab: "sponsors",
      };
    },
  },
];

/** The chips the panel offers. Same order as the rules, so every one resolves. */
export const VOICE_QUESTIONS: Array<{ id: string; question: string }> = VOICE_RULES.map((r) => ({
  id: r.id,
  question: r.question,
}));

export function answerStudioQuestion(
  raw: string,
  data: StudioData,
  guests: GuestRequest[]
): VoiceAnswer {
  const q = raw.trim();
  const rule = q ? VOICE_RULES.find((r) => r.test.test(q)) : undefined;
  if (!rule) {
    return {
      id: "vq-unknown",
      question: q || "…",
      answer: `This prototype answers ${VOICE_QUESTIONS.length} questions about your own numbers: ${VOICE_QUESTIONS.map((v) => v.question.replace(/\?$/, "")).join(", ")}. Ask one of those and the figures come off this studio.`,
      tab: null,
    };
  }
  const { answer, tab } = rule.resolve(data, guests);
  return { id: rule.id, question: rule.question, answer, tab };
}
