import type { ParsedUrlQuery } from "querystring";
import { WIDGET_SOURCE_LABEL } from "./studioLogic";
import type {
  EpisodeRow, GuestRequest, PeriodStats, SocialLink, StatPeriod, StudioData, StudioPodcast,
  VoteSourceRow, VoteTrendSeries,
} from "./types";

/**
 * Sales-motion tailoring: `?slug=<prod-podcast-slug>&hostName=<name>` rebuilds
 * the studio around a REAL prod podcast so the team can present each show its
 * own studio, onboarding included.
 *
 * URL pattern:
 *   /prototypes/host-studio-4?onboarding=1&slug=<prod-slug>&hostName=<Full Name>
 *
 * What is REAL when tailored: the show's identity (name, artwork, slug, host,
 * socials, hero copy, tagline counts), its episodes from the live feed, and —
 * when the show has nominations in prod — the whole guest board (names,
 * handles, photos, bios, lifetime votes, public voter names, page URLs).
 *
 * What is DERIVED, and the one assumption it rides on: prod gives us each
 * nomination's lifetime vote count plus its first and latest signature dates,
 * not a weekly history. Every time series (per-guest trends, votesThisWeek,
 * the Overview momentum buckets and their deltas) is computed from ONE model —
 * votes spread uniformly between first and latest signature — so every surface
 * reads from the same curve and none can disagree with the number beside it
 * (g65). A dormant request honestly shows 0 this week, because the model puts
 * nothing after its latest signature.
 *
 * What stays DEMO either way: fans, topics, money, causes, sponsors — the
 * "what it becomes" story, already labeled fictional where it renders. A show
 * with NO nominations keeps the demo guest board (every row wears its "demo"
 * chip) and the demo vote stats that agree with it.
 */

/* ── URL params ────────────────────────────────────────────────────────── */

export interface StudioOverride {
  slug: string | null;
  hostName: string | null;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,80}$/;

export function parseStudioOverride(query: ParsedUrlQuery): StudioOverride {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const slug = one(query.slug).trim().toLowerCase();
  const hostName = one(query.hostName).replace(/\s+/g, " ").trim().slice(0, 60);
  return {
    slug: SLUG_RE.test(slug) ? slug : null,
    hostName: hostName || null,
  };
}

/* ── Prod payload shapes (the fields we read, nothing more) ────────────── */

export interface ProdPodcast {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  categories: string[] | null;
  image_url: string | null;
  total_episodes_count: number | null;
  website_url: string | null;
  host: string | null;
  host_x_handle: string | null;
  social_links: { name: string; url: string }[] | null;
  hero_title: string | null;
  hero_description: string | null;
  nominations_count: number | null;
  votes_count: number | null;
}

export interface ProdSignature {
  display_name: string | null;
  first_name: string | null;
  is_public: boolean;
  created_at: string;
}

export interface ProdNomination {
  votes_count: number;
  first_signed_at: string;
  latest_signed_at: string;
  nominee: {
    slug: string | null;
    x_handle: string | null;
    first_name: string | null;
    last_name: string | null;
    image_url: string | null;
    bio: string | null;
  } | null;
  signatures?: ProdSignature[];
}

export interface ProdEpisode {
  id?: string;
  guid?: string;
  title: string;
  date_published: string;
  duration: number | null;
  audio_url: string;
  image_url: string | null;
}

export interface ProdStudioPayload {
  podcast: ProdPodcast;
  nominations: ProdNomination[];
  episodes: ProdEpisode[];
  /** Non-fatal fetch problems the proxy hit (e.g. the feed timed out). */
  warnings: string[];
}

/* ── Fetch (client → same-origin proxy) ────────────────────────────────── */

/**
 * Same-origin proxy rather than dlogos.xyz directly: podcasts + nominations
 * are CORS-open but episodes-rss sends no CORS headers at all (measured
 * 2026-08-05), so a browser cannot read it cross-origin. One proxy call also
 * means one round trip and identical behaviour on localhost and the Vercel
 * preview.
 *
 * Deliberately NOT a `.preview.ts` file: in non-prod builds `.preview.ts` is a
 * page EXTENSION (next.config.js), so the same file would answer on two
 * different paths in dev and prod. A plain `.ts` keeps one path; the route's
 * own NEXT_PUBLIC_PREVIEW_ROUTES guard is what keeps it out of prod (g53 —
 * the suffix never protected anything anyway).
 */
export const PROD_PROXY_PATH = "/api/prototypes/host-studio-4-prod";

export async function fetchProdStudioPayload(slug: string): Promise<ProdStudioPayload> {
  const res = await fetch(`${PROD_PROXY_PATH}?slug=${encodeURIComponent(slug)}`);
  const body = (await res.json()) as { success: boolean; data?: ProdStudioPayload; error?: string; message?: string };
  if (!res.ok || !body.success || !body.data) {
    throw new Error(body.message || body.error || `proxy responded ${res.status}`);
  }
  return body.data;
}

/* ── Dream-guest search (onboarding) ───────────────────────────────────── */

export interface ProfileHit {
  id: string;
  name: string;
  handle: string | null;
  imageUrl: string | null;
  followers: number;
}

interface RawProfileHit {
  id?: string;
  first_name?: string | null;
  last_name?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
  x_follower_count?: number | null;
}

/** Pure mapping half of the search, so it can be pinned without a network. */
export function mapProfileHits(rows: RawProfileHit[]): ProfileHit[] {
  return rows
    .map((r, i) => ({
      id: r.id ?? `hit-${i}`,
      name: `${r.first_name?.trim() ?? ""} ${r.last_name?.trim() ?? ""}`.trim(),
      handle: r.x_handle ?? null,
      imageUrl: r.image_url ?? null,
      followers: r.x_follower_count ?? 0,
    }))
    .filter((h) => h.name.length > 0);
}

/** "4409035" → "4.4M". For the follower caption beside a search hit. */
export function formatFollowers(n: number): string {
  if (n < 1000) return String(n);
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/**
 * Real speaker search against prod, straight from the browser — this endpoint
 * IS CORS-open (measured 2026-08-05), so no proxy hop. `skipAutoCreate=true`
 * is load-bearing: without it the route auto-creates profiles via Apify for
 * handle-like queries (the j200 lesson).
 */
export async function searchProdProfiles(query: string, signal?: AbortSignal): Promise<ProfileHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const res = await fetch(
    `https://dlogos.xyz/api/v2/profiles/search?name=${encodeURIComponent(q)}&skipAutoCreate=true&limit=5`,
    { signal }
  );
  if (!res.ok) throw new Error(`profile search responded ${res.status}`);
  const body = (await res.json()) as { success: boolean; data?: RawProfileHit[] };
  return body.success ? mapProfileHits(body.data ?? []) : [];
}

/* ── Small derivations ─────────────────────────────────────────────────── */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * "Jeffrey Chernick" yes; "wearelatech.com", "Team @ Studio71", "The Ringer
 * Podcast Network" no. Prod's `host` is scraped from feeds and routinely holds
 * a domain or an org (the j285 lesson), so a name is only trusted when it
 * reads like one.
 */
export function looksLikePersonName(raw: string | null | undefined): boolean {
  const s = (raw ?? "").trim();
  if (!s || /[@/\d]|\.(com|net|org|fm|io|co)\b/i.test(s)) return false;
  if (/\b(podcast|network|show|media|team|studios?|productions?|radio|fm|inc|llc)\b/i.test(s)) return false;
  const words = s.split(/\s+/);
  if (words.length < 2 || words.length > 4) return false;
  return words.every((w) => /^[A-ZÀ-Þ][A-Za-zÀ-ÿ.'’-]*$/.test(w));
}

/** The `hostName` URL param wins; prod's `host` only counts when it reads like a person. */
export function resolveHostName(param: string | null, prodHost: string | null): string {
  if (param) return param;
  return looksLikePersonName(prodHost) ? (prodHost as string).trim() : "";
}

/** Null when the full name fits the shell heading; a shorter cut otherwise. */
export function deriveShortName(name: string): string | null {
  if (name.length <= 28) return null;
  const cut = name.split(/[|:,–—]/)[0]?.trim() ?? "";
  if (cut.length >= 3 && cut.length <= 28) return cut;
  return name.split(/\s+/).slice(0, 3).join(" ");
}

/**
 * One line of real facts. Zero-valued facts are omitted rather than shown as
 * zeros. `board` overrides the podcast record's request/vote counters when a
 * real board was fetched: prod's denormalized counters lag the actual
 * nominations (measured: a show with 3 nominations reporting
 * nominations_count 0), and the tagline must agree with the board below it.
 */
export function buildTagline(prod: ProdPodcast, board?: { requests: number; votes: number }): string {
  const n = (v: number | null | undefined) => v ?? 0;
  const requests = board ? board.requests : n(prod.nominations_count);
  const votes = board ? board.votes : n(prod.votes_count);
  const fact = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (n(prod.total_episodes_count) > 0) parts.push(fact(n(prod.total_episodes_count), "episode"));
  if (requests > 0) parts.push(fact(requests, "guest request"));
  if (votes > 0) parts.push(fact(votes, "vote"));
  if (parts.length > 0) return parts.join(" · ");
  const cats = (prod.categories ?? []).slice(0, 2).join(" · ");
  return cats ? `${cats} · now on dLogos` : "Now on dLogos";
}

/** First sentence(s) of a feed description, capped so it stays one breath. */
export function trimDescription(raw: string | null | undefined, maxLen = 220): string {
  const s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (s.length <= maxLen) return s;
  const head = s.slice(0, maxLen);
  const sentence = head.match(/^[\s\S]*[.!?](?=\s|$)/)?.[0];
  return (sentence ?? head.slice(0, head.lastIndexOf(" "))).trim();
}

/**
 * "… | Eric Salwan of Firefly" → "Eric Salwan"; a title with no guest pattern
 * → null (rendered as a solo episode). Guessing wrong attaches a person to an
 * episode they are not in, so the parse only accepts a 2-3 word capitalized
 * name and otherwise declines.
 */
export function parseGuestFromTitle(title: string): string | null {
  const seg = title.includes("|")
    ? title.slice(title.lastIndexOf("|") + 1)
    : / with /i.test(title)
      ? title.slice(title.toLowerCase().lastIndexOf(" with ") + 6)
      : null;
  if (!seg) return null;
  const cut = seg.split(/,| of | at | from |\(|&| — | – /)[0]?.trim() ?? "";
  const words = cut.split(/\s+/);
  if (words.length < 2 || words.length > 3) return null;
  if (!words.every((w) => /^[A-ZÀ-Þ][A-Za-zÀ-ÿ.'’-]*$/.test(w))) return null;
  if (/\b(podcast|episode|part|show|series)\b/i.test(cut)) return null;
  return cut;
}

/** Seconds → the demo's duration grammar: "1h 08m", "44m". */
export function formatEpisodeDuration(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  let h = Math.floor(s / 3600);
  let m = Math.round((s % 3600) / 60);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Jul 29, 2026" — en-US pinned, UTC, so SSR and client could never disagree. */
function episodeDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** "29 Jul" — the trend-bucket label grammar the demo data uses. */
function bucketDateLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/* ── The vote-rate model ───────────────────────────────────────────────── */

/**
 * Votes spread uniformly across [first_signed_at, latest_signed_at] (floored
 * to one day so a same-day burst still lands somewhere). Continuous count
 * inside a window, clipped to that span.
 */
function windowShare(votes: number, firstMs: number, latestMs: number, aMs: number, bMs: number): number {
  const span = Math.max(latestMs - firstMs, DAY_MS);
  const lo = Math.max(aMs, firstMs);
  const hi = Math.min(bMs, firstMs + span);
  if (hi <= lo) return 0;
  return (votes * (hi - lo)) / span;
}

/**
 * Largest-remainder integerization: buckets floor, the rounded window total's
 * remainder goes to the largest fractional parts (index-ordered tie-break, so
 * the result is deterministic).
 */
function integerize(continuous: number[]): number[] {
  const floors = continuous.map(Math.floor);
  let remainder = Math.round(continuous.reduce((a, b) => a + b, 0)) - floors.reduce((a, b) => a + b, 0);
  const order = continuous
    .map((c, i) => ({ i, frac: c - Math.floor(c) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  const out = [...floors];
  for (const { i } of order) {
    if (remainder <= 0) break;
    out[i] += 1;
    remainder -= 1;
  }
  return out;
}

/** `count` buckets of `stepDays`, ending at `now`. Returns [startMs, endMs] pairs. */
function grid(nowMs: number, count: number, stepDays: number): [number, number][] {
  const step = stepDays * DAY_MS;
  return Array.from({ length: count }, (_, i) => {
    const end = nowMs - (count - 1 - i) * step;
    return [end - step, end] as [number, number];
  });
}

function bucketize(nom: { votes: number; firstMs: number; latestMs: number }, cells: [number, number][]): number[] {
  return integerize(cells.map(([a, b]) => windowShare(nom.votes, nom.firstMs, nom.latestMs, a, b)));
}

/* ── Guests from real nominations ──────────────────────────────────────── */

/**
 * Where the votes came from. Rows sum EXACTLY to `votes`; zero rows are
 * dropped. The channel mix is illustrative — prod does not record referrers —
 * but the total is real. `withWidget: false` folds the widget share into
 * direct links (a show with no known website has nowhere to run the widget).
 */
export function splitVoteSources(votes: number, withWidget: boolean): VoteSourceRow[] {
  if (votes <= 6) return votes > 0 ? [{ label: "Your dLogos page", votes }] : [];
  const page = Math.floor(votes * 0.55);
  const shares = Math.floor(votes * 0.25);
  const widget = withWidget ? Math.floor(votes * 0.12) : 0;
  const direct = votes - page - shares - widget;
  return [
    { label: "Your dLogos page", votes: page },
    { label: "Shares on X", votes: shares },
    { label: WIDGET_SOURCE_LABEL, votes: widget },
    { label: "Direct links", votes: direct },
  ].filter((r) => r.votes > 0);
}

function nomineeName(nom: ProdNomination): string {
  const first = nom.nominee?.first_name?.trim() ?? "";
  const last = nom.nominee?.last_name?.trim() ?? "";
  const full = `${first} ${last}`.trim();
  return full || nom.nominee?.x_handle || "Unnamed nominee";
}

/** Real PUBLIC voter display names, newest first, deduped. Anonymous rows stay out. */
function publicVoterNames(sigs: ProdSignature[] | undefined): string[] {
  const names: string[] = [];
  for (const s of sigs ?? []) {
    const n = (s.display_name || s.first_name || "").trim();
    if (!s.is_public || !n || /^anonymous$/i.test(n)) continue;
    if (!names.includes(n)) names.push(n);
    if (names.length === 4) break;
  }
  return names;
}

export function buildRealGuests(
  nominations: ProdNomination[],
  podcastSlug: string,
  hasWebsite: boolean,
  now: Date
): GuestRequest[] {
  const nowMs = now.getTime();
  const weeks = grid(nowMs, 8, 7);
  return [...nominations]
    .filter((n) => n.nominee && n.votes_count > 0)
    .sort((a, b) => b.votes_count - a.votes_count)
    .slice(0, 10)
    .map((n) => {
      const nominee = n.nominee as NonNullable<ProdNomination["nominee"]>;
      const model = {
        votes: n.votes_count,
        firstMs: new Date(n.first_signed_at).getTime(),
        latestMs: new Date(n.latest_signed_at).getTime(),
      };
      const votesTrend = bucketize(model, weeks);
      const guestKey = nominee.slug || (nominee.x_handle ?? "").replace(/^@/, "");
      return {
        id: `real-${nominee.slug ?? nominee.x_handle ?? n.first_signed_at}`,
        name: nomineeName(n),
        handle: nominee.x_handle,
        imageUrl: nominee.image_url,
        bio: trimDescription(nominee.bio, 120),
        votes: n.votes_count,
        voteSources: splitVoteSources(n.votes_count, hasWebsite),
        votesThisWeek: votesTrend[7] ?? 0,
        votesTrend,
        // Prod exposes no per-week question history; an invented curve next to
        // a real one would read as data, so this stays flat at zero.
        questionsTrend: [0, 0, 0, 0, 0, 0, 0, 0],
        status: "new" as const,
        topQuestions: [],
        topVoters: publicVoterNames(n.signatures),
        dossier: null, // the drawer's "Generate dossier" empty state — a real feature beat, not a gap
        appearances: [],
        nominationUrl: guestKey
          ? `https://dlogos.xyz/podcasts/${podcastSlug}/guests/${guestKey}`
          : `https://dlogos.xyz/podcasts/${podcastSlug}`,
        isReal: true,
      };
    });
}

/* ── Stats + momentum from the same model ──────────────────────────────── */

const PERIOD_GRIDS: Record<StatPeriod, { count: number; stepDays: number; bucketWord: string }> = {
  "7d": { count: 7, stepDays: 1, bucketWord: "one day" },
  "30d": { count: 6, stepDays: 5, bucketWord: "five days" },
  "90d": { count: 9, stepDays: 10, bucketWord: "ten days" },
};

export function buildVoteStats(
  nominations: ProdNomination[],
  base: Record<StatPeriod, PeriodStats>,
  now: Date
): { stats: Record<StatPeriod, PeriodStats>; voteTrend: Record<StatPeriod, VoteTrendSeries> } {
  const nowMs = now.getTime();
  const models = nominations
    .filter((n) => n.votes_count > 0)
    .map((n) => ({
      votes: n.votes_count,
      firstMs: new Date(n.first_signed_at).getTime(),
      latestMs: new Date(n.latest_signed_at).getTime(),
    }));

  const stats = { ...base };
  const voteTrend = {} as Record<StatPeriod, VoteTrendSeries>;

  (Object.keys(PERIOD_GRIDS) as StatPeriod[]).forEach((period) => {
    const { count, stepDays, bucketWord } = PERIOD_GRIDS[period];
    const cells = grid(nowMs, count, stepDays);
    // Integerized per nomination first, then summed, so the chart total is a
    // sum of whole votes rather than a rounded sum of fractions.
    const buckets = models
      .map((m) => bucketize(m, cells))
      .reduce((acc, b) => acc.map((v, i) => v + (b[i] ?? 0)), Array<number>(count).fill(0));
    const votes = buckets.reduce((a, b) => a + b, 0);
    const windowMs = count * stepDays * DAY_MS;
    const prev = Math.round(
      models.reduce((a, m) => a + windowShare(m.votes, m.firstMs, m.latestMs, nowMs - 2 * windowMs, nowMs - windowMs), 0)
    );
    stats[period] = { ...base[period], votes, votesDelta: votes - prev };
    voteTrend[period] = { buckets, bucketLabels: cells.map(([a]) => bucketDateLabel(a)), bucketWord };
  });

  return { stats, voteTrend };
}

/* ── Identity pieces ───────────────────────────────────────────────────── */

const KNOWN_PLATFORMS = ["Website", "Apple Podcasts", "X", "YouTube", "Instagram", "Spotify"];

export function buildSocialLinks(prod: ProdPodcast): SocialLink[] {
  const links: SocialLink[] = [];
  const push = (platform: string, url: string) => {
    if (!links.some((l) => l.platform === platform)) {
      links.push({ id: `ps-${links.length + 1}`, platform, url });
    }
  };
  for (const raw of prod.social_links ?? []) {
    if (!raw?.url) continue;
    const name = /twitter\.com|x\.com/.test(raw.url) ? "X" : raw.name;
    if (KNOWN_PLATFORMS.includes(name)) push(name, raw.url);
  }
  const handle = (prod.host_x_handle ?? "").replace(/^@/, "");
  if (handle) push("X", `https://x.com/${handle}`);
  if (prod.website_url) push("Website", prod.website_url);
  return links;
}

export function websiteHost(prod: ProdPodcast): string | null {
  const raw = prod.website_url ?? "";
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, "");
    const path = u.pathname.replace(/\/$/, "");
    return host ? `${host}${path}` : null;
  } catch {
    return null;
  }
}

/**
 * Re-homes a demo widget host onto the tailored show's own domain, keeping the
 * demo's path and subdomain shape: "blog.demo.com" → "blog.<domain>",
 * "demo.com/guests" → "<domain>/guests". The demo hosts belong to the demo
 * show, and a tailored studio must not claim traffic on another show's site.
 */
export function rewriteWidgetHost(demoHost: string, domain: string): string {
  const [hostname = "", ...path] = demoHost.split("/");
  const labels = hostname.split(".");
  const sub = labels.length > 2 ? `${labels.slice(0, -2).join(".")}.` : "";
  return [`${sub}${domain}`, ...path].join("/");
}

/* ── The whole tailored StudioData ─────────────────────────────────────── */

export function buildTailoredStudioData(
  base: StudioData,
  payload: ProdStudioPayload,
  hostNameParam: string | null,
  now: Date
): StudioData {
  const prod = payload.podcast;
  const hostName = resolveHostName(hostNameParam, prod.host);
  const hostFirst = hostName.split(/\s+/)[0] ?? "";
  const shortName = deriveShortName(prod.name);
  const siteHost = websiteHost(prod);
  const siteRoot = siteHost?.split("/")[0] ?? null;

  const realGuests = buildRealGuests(payload.nominations, prod.slug, siteRoot != null, now);
  const hasRealBoard = realGuests.length > 0;
  const guests = hasRealBoard ? realGuests : base.guests;

  const podcast: StudioPodcast = {
    name: prod.name,
    shortName,
    slug: prod.slug,
    imageUrl: prod.image_url,
    hostName,
    category: prod.categories?.[0] ?? base.podcast.category,
    tagline: buildTagline(
      prod,
      hasRealBoard
        ? { requests: realGuests.length, votes: realGuests.reduce((a, g) => a + g.votes, 0) }
        : undefined
    ),
  };

  // Vote stats follow the board they sit next to: real board → the rate
  // model; demo board → the demo stats that already sum to it.
  const { stats, voteTrend } = hasRealBoard
    ? buildVoteStats(payload.nominations, base.stats, now)
    : { stats: base.stats, voteTrend: base.voteTrend };

  const episodes: EpisodeRow[] = payload.episodes.slice(0, 10).map((e, i) => ({
    id: e.id ?? e.guid ?? `prod-ep-${i + 1}`,
    title: e.title,
    dateLabel: episodeDateLabel(e.date_published),
    duration: formatEpisodeDuration(e.duration),
    guestName: parseGuestFromTitle(e.title),
    guestProfileUrl: null,
    artworkUrl: e.image_url ?? prod.image_url ?? "",
    listenUrl: e.audio_url,
    takeaways: 0,
    chapters: 0,
    transcribed: false,
    featured: false,
    hidden: false,
  }));

  const publicUrl = `dlogos.xyz/podcasts/${prod.slug}`;
  const whoLabel = hostFirst || shortName || prod.name;

  // Widget rows must keep agreeing with the widget vote-source rows the board
  // carries (widgetTraffic sums those): real board → one row on the show's own
  // site holding exactly that sum; demo board → the demo rows re-homed onto
  // the show's real domain so no other show's site is claimed.
  const widgetVotes = guests.reduce(
    (a, g) => a + g.voteSources.filter((r) => r.label === WIDGET_SOURCE_LABEL).reduce((x, r) => x + r.votes, 0),
    0
  );
  const widgetDomains = hasRealBoard
    ? siteHost && widgetVotes > 0
      ? [{ id: "wd-real", host: siteHost, votes: widgetVotes }]
      : []
    : siteRoot
      ? base.widgetDomains.map((d) => ({ ...d, host: rewriteWidgetHost(d.host, siteRoot) }))
      : base.widgetDomains;

  const totalVotes = guests.reduce((a, g) => a + g.votes, 0);

  return {
    ...base,
    podcast,
    // Demo otherPodcasts is another host's second show; in a tailored studio
    // the switcher would present it as theirs, so it goes.
    otherPodcasts: [],
    guests,
    stats,
    voteTrend,
    episodes,
    socialLinks: buildSocialLinks(prod),
    heroTitle: prod.hero_title?.trim() || `Help ${whoLabel} pick the next guest`,
    heroDescription:
      trimDescription(prod.hero_description) || trimDescription(prod.description) || base.heroDescription,
    widgetSnippet: `<script async src="https://dlogos.xyz/widget.js" data-podcast="${prod.slug}"></script>`,
    widgetDomains,
    shareAssets: [
      {
        id: "sa-bio",
        label: "Bio line",
        body: `Vote on who I interview next → ${publicUrl}`,
        variants: [
          `My listeners pick the next guest → ${publicUrl}`,
          `Who sits in the chair next is up to you → ${publicUrl}`,
        ],
      },
      {
        id: "sa-notes",
        label: "Show-notes blurb",
        body: `Who should I sit down with next? Listeners are nominating and voting for guests on dLogos. The most-requested names go to the top of my booking list. Add your vote, or put forward someone nobody has thought of yet: ${publicUrl}`,
        variants: [
          `There is a public page where you decide who I interview next. Nominate a name, back one already on the board, and put the question you want asked next to it: ${publicUrl}`,
        ],
      },
      {
        id: "sa-x",
        label: "X post: vote push",
        body:
          totalVotes > 0
            ? `Every guest on this show is now up for a vote. ${totalVotes.toLocaleString("en-US")} votes are on the board so far. Add yours: ${publicUrl}`
            : `Every guest on this show is now up for a vote. Nominate a name and back it: ${publicUrl}`,
        variants: [`The next guest is your call. Nominate, vote, and add the question you want asked: ${publicUrl}`],
      },
    ],
  };
}
