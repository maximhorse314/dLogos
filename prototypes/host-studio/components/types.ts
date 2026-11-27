/**
 * Host Studio prototype types. Frontend-only mock — see data.ts for
 * provenance labels (what's real prod data vs fictional).
 */

export type StudioTabId =
  | "overview" | "guests" | "fans" | "pledges" | "topics" | "episodes" | "page" | "grow" | "sponsors";

export type StatPeriod = "7d" | "30d" | "90d";

export interface StudioPodcast {
  name: string;
  /**
   * Short display form for tight chrome. This show's feed title is a whole
   * sentence, so the shell heading wears the short form while the full name
   * stays on the switcher, the alt text and the hover title. null = the name
   * is already short enough.
   */
  shortName: string | null;
  slug: string;              // real prod slug — publicUrl derives from it
  imageUrl: string | null;   // RAW url; render through imageUrlOr
  hostName: string;
  category: string;
  tagline: string;           // one line under the name in the shell header
}

export interface PeriodStats {
  votes: number;        votesDelta: number;      // delta vs the previous equal window, signed
  newFans: number;      newFansDelta: number;
  pageViews: number;    pageViewsDelta: number;
  pledgedCents: number; pledgedCentsDelta: number;
}

export type GuestStatus = "new" | "contacted" | "scheduled" | "appeared";

export interface GuestDossier {
  summary: string;       // 2-3 sentence who-they-are
  whyNow: string;        // the timely hook
  angles: string[];      // 3-4 conversation angles
  recentWork: string[];  // 2-3 recent items (book/paper/appearance)
}

export interface GuestRequest {
  id: string;
  name: string;
  handle: string | null;      // @lowercase or null (X-less nominees exist)
  imageUrl: string | null;    // RAW
  bio: string;                // one line
  votes: number;
  votesThisWeek: number;
  votesTrend: number[];       // 8 points, weekly buckets, for the sparkline
  status: GuestStatus;
  topQuestions: string[];     // what fans want asked (2-4)
  topVoters: string[];        // FICTIONAL fan display names (3-5)
  dossier: GuestDossier | null; // null = "Generate dossier" empty state
  nominationUrl: string;      // real public page URL when isReal
  isReal: boolean;            // true = real prod nomination (name/votes/image real)
}

export interface FanEvent { dateLabel: string; text: string; }

export interface FanRow {
  id: string;
  name: string;               // FICTIONAL
  handle: string | null;
  email: string;              // FICTIONAL — @example.com style domains only
  imageUrl: string | null;    // null → hexagon initials
  votes: number;
  topics: number;
  comments: number;
  shares: number;
  referrals: number;
  boostsCents: number;        // charged-now support
  pledgesCents: number;       // committed, conditional
  firstSeen: string;          // "Mar 2026"
  timeline: FanEvent[];       // newest first, 4-6 entries
  isAnonymous?: boolean;      // aggregate-only row, no email/name exposure
}

export interface Cause {
  id: string;
  name: string;               // real dLogos pledge-causes where possible
  mission: string;            // one clause
}

export interface Milestone {
  id: string;
  thresholdCents: number;
  reward: string;             // host-defined bespoke reward ("I'll record a...")
}

export interface PledgeSummary {
  committedCents: number;     // conditional pledges — charged only if the episode happens
  chargedCents: number;       // boosts already charged
  releasedCents: number;      // released to beneficiaries to date
  backers: number;
}

export interface TopicRow {
  id: string;
  type: "question" | "statement";
  text: string;
  guestName: string | null;   // null = podcast-level topic
  upvotes: number;
  comments: number;
  voters: string[];           // FICTIONAL fan names (subset shown)
  state: "normal" | "featured" | "hidden" | "answered";
}

export interface PageSection { id: string; label: string; visible: boolean; }
export interface SocialLink  { id: string; platform: string; url: string; }

export interface EpisodeRow {
  id: string;
  title: string;
  dateLabel: string;
  duration: string;
  guestName: string | null;   // null = solo episode
  artworkUrl: string;         // RAW per-episode art; proxy at render
  listenUrl: string;          // the episode's real audio URL from the feed
  /** Revealed once transcribed — varied per episode. */
  takeaways: number;
  chapters: number;
  transcribed: boolean;
  featured: boolean;
  hidden: boolean;
}

export interface Sponsor {
  id: string;
  name: string;
  category: string;
  since: string;
  /** Local static asset. null → monogram tile (we host no other brand's logo). */
  logoSrc: string | null;
  /** false → renders the "demo" chip, same honesty convention as guests. */
  isReal: boolean;
}

export interface NetworkSponsor {
  id: string;
  name: string;
  category: string;
  /** Illustrative audience-fit score — see the footnote in SponsorsTab. */
  matchPct: number;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;               // "Producer", "Editor", "Invited"
  email: string;
  pending?: boolean;          // invited, hasn't accepted
}

export interface ChecklistItem {
  id: string;
  label: string;
  detail: string;             // one explanatory line
  done: boolean;
}

export type OutreachTone = "warm" | "direct" | "playful";

export interface OutreachTemplate {
  tone: OutreachTone;
  label: string;
  /** Tokens: {{guest}} {{podcast}} {{host}} {{votes}} {{topQuestion}} */
  body: string;
}

export interface ActivityItem {
  id: string;
  dateLabel: string;          // "2h ago", "Jul 28"
  kind: "vote" | "topic" | "pledge" | "share" | "follow";
  text: string;               // "Maya R. voted for Patrick Collison"
}

export interface ShareAsset {
  id: string;
  label: string;              // "Bio line", "Show-notes blurb", "X post: vote push"
  body: string;               // the copyable text
}

export interface StudioData {
  podcast: StudioPodcast;
  /** Whole fan base, incl. everyone outside the leaderboard's top rows. */
  totalFans: number;
  otherPodcasts: StudioPodcast[];   // 1 extra entry so the switcher is demonstrable
  stats: Record<StatPeriod, PeriodStats>;
  activity: ActivityItem[];         // 8-10 rows
  guests: GuestRequest[];           // 8-10 rows, mixed statuses
  fans: FanRow[];                   // 10-12 rows incl. 1 anonymous aggregate
  causes: Cause[];                  // 6 available causes
  selectedCauseIds: string[];       // initial selection (1-3)
  milestones: Milestone[];          // initial ladder (3 rungs)
  pledges: PledgeSummary;
  topics: TopicRow[];               // 8-10 rows, both types
  pageSections: PageSection[];      // mirrors the real podcast page sections
  socialLinks: SocialLink[];
  heroTitle: string;
  heroDescription: string;
  boostEnabled: boolean;
  pledgeEnabled: boolean;
  episodes: EpisodeRow[];           // REAL episodes; statuses are fictional
  sponsors: Sponsor[];              // the show's existing sponsors
  sponsorNetwork: NetworkSponsor[]; // MOCK — the dLogos sponsor network pitch
  team: TeamMember[];               // FICTIONAL — producers are the primary users
  checklist: ChecklistItem[];       // 5 items, 2 pre-done
  outreachTemplates: OutreachTemplate[]; // exactly 3, one per tone
  shareAssets: ShareAsset[];        // 4-5
  widgetSnippet: string;            // the <script> embed block
}

export const STUDIO_TAB_IDS: StudioTabId[] = [
  "overview", "guests", "fans", "pledges", "topics", "episodes", "page", "grow", "sponsors",
];

export const STUDIO_TAB_LABELS: Record<StudioTabId, string> = {
  overview: "Overview",
  guests: "Guest requests",
  fans: "Fans",
  pledges: "Pledges & causes",
  topics: "Topics",
  episodes: "Episodes",
  page: "Page",
  grow: "Grow",
  sponsors: "Sponsors",
};
