/**
 * Host Studio prototype types. Frontend-only mock — see data.ts for
 * provenance labels (what's real prod data vs fictional).
 */

export type StudioTabId =
  | "overview" | "guests" | "fans" | "pledges" | "topics" | "zeitgeist" | "episodes" | "page"
  | "amplify" | "network" | "notifications" | "integrations" | "sponsors" | "settings" | "faqs";

export type StatPeriod = "7d" | "30d" | "90d";

export interface StudioPodcast {
  name: string;              // the show's full name, as prod stores it
  /**
   * What the shell's identity heading says when the full name is too long for
   * it. A feed title can run to a sentence ("WeAreLATech Los Angeles Startups
   * Podcast, hosted by Espree Devora"), and truncating that in the header
   * costs the tagline its room. Null means the full name already fits.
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
  // v2: the stat rail scrolls, so it carries four more.
  shares: number;         sharesDelta: number;
  topicsFiled: number;    topicsFiledDelta: number;
  transcripts: number;    transcriptsDelta: number;
  sponsorIntros: number;  sponsorIntrosDelta: number;
}

/**
 * The pipeline, plus two host verdicts. "interested" is the host flagging a
 * request worth pursuing before any outreach exists; "archived" is out of the
 * running without being deleted — the votes are still real, so the row keeps
 * existing and is merely off the working board.
 */
export type GuestStatus = "new" | "interested" | "contacted" | "scheduled" | "appeared" | "archived";

export interface GuestDossier {
  summary: string;       // 2-3 sentence who-they-are
  whyNow: string;        // the timely hook
  angles: string[];      // 3-4 conversation angles
  recentWork: string[];  // 2-3 recent items (book/paper/appearance)
}

/** One past appearance, shown in the guest drawer. */
export interface GuestAppearance {
  id: string;
  showName: string;
  title: string;
  dateLabel: string;
  isOwnShow: boolean;
}

/** A guest dLogos suggests, with our internal heat score. */
export interface SuggestedGuest {
  id: string;
  name: string;
  handle: string | null;
  bio: string;
  /** Internal ranking, 0-100. Illustrative. */
  heat: number;
  heatMove: number;            // change over the last 7 days, signed
  /** Every line carries the source it came from, shown as a footnote. */
  overview: SourcedLine[];
  whyNow: SourcedLine[];
  angles: SourcedLine[];
}

export interface SourcedLine {
  text: string;
  source: string;              // footnote label, e.g. "Apple Podcasts charts, Jul 2026"
}

export type OutreachChannel = "email" | "dm" | "text";

export interface GuestRequest {
  id: string;
  name: string;
  handle: string | null;      // @lowercase or null (X-less nominees exist)
  imageUrl: string | null;    // RAW
  bio: string;                // one line
  votes: number;
  votesThisWeek: number;
  votesTrend: number[];       // 8 points, weekly buckets, for the sparkline
  /**
   * Questions filed on this request, same 8 weekly buckets as `votesTrend`, so
   * the drawer's chart plots two series against one axis of time. Bounded by
   * the votes in the same week (you cannot file a question without arriving).
   */
  questionsTrend: number[];
  status: GuestStatus;
  topQuestions: string[];     // what fans want asked (2-4)
  topVoters: string[];        // FICTIONAL fan display names (3-5)
  dossier: GuestDossier | null; // null = "Generate dossier" empty state
  appearances: GuestAppearance[]; // recent appearances, host-visible research
  nominationUrl: string;      // real public page URL when isReal
  isReal: boolean;            // true = real prod nomination (name/votes/image real)
  /**
   * Where the votes arrived from. Rows SUM to `votes` exactly (asserted in
   * dataArithmetic.test.ts) — a breakdown that disagrees with the number
   * beside it is worse than no breakdown. Channel mix is illustrative.
   */
  voteSources: VoteSourceRow[];
}

export interface VoteSourceRow {
  label: string;
  votes: number;
}

export interface FanEvent {
  dateLabel: string;
  text: string;
  /** v2: the one next move this record suggests. */
  ctaLabel?: string;
  ctaPreview?: string;         // what the action would send/do
}

/** One line behind a pledged/boosted total. Rows sum to the box exactly. */
export interface MoneyDetail {
  id: string;
  dateLabel: string;
  amountCents: number;
  nomination: string;          // which guest request it went to
}

/** A drafted message dLogos suggests the host send. */
export interface SuggestedMessage {
  id: string;
  fanId: string;
  fanName: string;
  /** When the thing that prompted this happened. Shown in the suggestion list. */
  dateLabel: string;
  reason: string;              // why now, in one line
  draft: string;               // the message body
}

/** Where a suggested message stands. Skipped is recoverable, never deleted. */
export type MessageStatus = "pending" | "scheduled" | "skipped";

/** One of the three platforms the wall of love reads from. */
export type WallPlatform = "X" | "Instagram" | "YouTube";

/** A public post about the show, for the wall of love. */
export interface WallPost {
  id: string;
  author: string;
  handle: string;
  platform: WallPlatform;
  dateLabel: string;
  text: string;
  /** A drafted reply in the host's voice. Canned, labeled where it renders. */
  suggestedReply: string;
}

/**
 * One fan asked for a video. `delivered` is the fact; `perk` is what the show
 * owes them for it, so a delivered video with an unsent perk is visible rather
 * than quietly closed.
 */
export interface VideoAskRow {
  id: string;
  fanId: string;               // a real row in `fans`
  name: string;
  askedOn: string;
  delivered: boolean;
  deliveredOn: string | null;  // null while it is still outstanding
  perk: "not earned" | "owed" | "sent";
}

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
  pledgeDetails: MoneyDetail[]; // sums to pledgesCents exactly
  boostDetails: MoneyDetail[];  // sums to boostsCents exactly
  isAnonymous?: boolean;      // aggregate-only row, no email/name exposure
}

/**
 * One post an organisation published about the show, with what it drove.
 * The relationship modal sums these per campaign, so the totals can never
 * disagree with the rows above them.
 */
export interface CauseSupportPost {
  id: string;
  dateLabel: string;
  platform: string;
  text: string;
  campaign: string;           // which nomination it referenced — a real guest name
  visitors: number;
  newFans: number;
  pledgedCents: number;
}

/**
 * A real 501(c)(3) that money for a cause area reaches, as listed on every.org
 * — the directory dLogos already uses for pledge destinations
 * (`lib/pledging/every.ts`, `verified_organizations.every_org_slug`).
 *
 * A cause on this screen is a FIELD OF WORK, not a brand, so the orgs are what
 * make it concrete: "scientific research" is an intention, Society for Science
 * is a bank account. Every field here is real — the name, the profile URL and
 * the logo all come from the every.org API — because a fabricated charity is
 * the one invention this screen cannot survive.
 */
export interface PartnerOrg {
  name: string;
  /** every.org profile — the public record, and where a host can check us. */
  url: string;
  /** every.org's own Cloudinary rendition. EXTERNAL: proxy before rendering. */
  logoUrl: string;
}

export interface Cause {
  id: string;
  name: string;               // real dLogos pledge-causes where possible
  mission: string;            // one clause
  /**
   * Real every.org nonprofits this cause area funds. Empty is legitimate and
   * renders as nothing — never as a placeholder mark.
   */
  orgs: PartnerOrg[];
  /** Certified dLogos partner: the org has confirmed the destination account. */
  verified: boolean;
  /** The host's own reason, captured at onboarding. null = never answered. */
  why: string | null;
  /** Whether a video reason has already been recorded. */
  videoRecorded: boolean;
  /** How the org has supported the show back. Empty = no posts yet. */
  posts: CauseSupportPost[];
}

/** A cause dLogos suggests. Illustrative, and labeled as such on screen. */
export interface SuggestedCause {
  id: string;
  name: string;
  mission: string;
  reason: string;             // why this show in particular
}

export interface Milestone {
  id: string;
  thresholdCents: number;
  reward: string;             // host-defined bespoke reward ("I'll record a...")
  /** Which nomination the rung belongs to. null = the show-wide ladder. */
  nominationId: string | null;
}

/**
 * A rung dLogos proposes. The REWARD is canned; the threshold is derived per
 * ladder (suggestedRungThresholds), because a fixed dollar figure is either
 * already crossed on the show-wide ladder or unreachable on a small campaign.
 */
export interface SuggestedMilestone {
  id: string;
  reward: string;
  rationale: string;
}

/**
 * Money and attention per nomination. Σ committedCents === pledges
 * .committedCents and Σ chargedCents === pledges.chargedCents EXACTLY, and
 * every row sits at or above what the named fans in `fans` put into it (the
 * rest is the anonymous aggregate).
 */
export interface CampaignMoney {
  guestId: string;
  guestName: string;
  committedCents: number;
  chargedCents: number;
  /** Views of that nomination's page. Σ + podcastPageViews === 90d pageViews. */
  pageViews: number;
}

/** One cause's share of a release. */
export interface ImpactRelease {
  causeId: string;
  cents: number;
}

/**
 * A dated moment in the impact report. Releases are attached to the moment
 * that produced them, so the per-cause cards and the timeline are two views of
 * one array rather than two numbers that have to be kept in step.
 */
export interface ImpactMoment {
  id: string;
  dateLabel: string;
  title: string;
  detail: string;
  releases: ImpactRelease[];  // empty when the moment moved no money
}

/** A block of copy the host can hand to fans verbatim. */
export interface ImpactCard {
  id: string;
  label: string;
  body: string;
}

/**
 * Off-platform attention. Page views live on the campaigns; these are the
 * numbers that have no other home.
 */
export interface SocialImpressions {
  ownPosts: number;
  ownImpressions: number;
  taggedPosts: number;
  taggedImpressions: number;
  /** The show page itself. Σ campaign pageViews + this === 90d pageViews. */
  podcastPageViews: number;
}

export interface FaqEntry {
  id: string;
  question: string;
  answer: string[];           // paragraphs
}

export interface PledgeSummary {
  committedCents: number;     // conditional pledges — charged only if the episode happens
  chargedCents: number;       // boosts already charged
  releasedCents: number;      // released to beneficiaries to date
  backers: number;
}

/**
 * Who a question is aimed at. The Topics tab is organised around this: a
 * question the host answers, a question to put to a named guest, and a
 * question riding an open nomination are three different jobs.
 */
export type TopicTargetKind = "host" | "guest" | "nomination";

export interface TopicTarget {
  kind: TopicTargetKind;
  /** Guest or nomination name. null only when kind is "host". */
  name: string | null;
}

/** One public comment under a topic, shown in the click-in. */
export interface TopicComment {
  id: string;
  author: string;             // FICTIONAL fan name
  handle: string | null;
  dateLabel: string;
  text: string;
  upvotes: number;            // never above the topic's own upvotes
}

export interface TopicRow {
  id: string;
  type: "question" | "statement";
  text: string;
  guestName: string | null;   // null = podcast-level topic
  target: TopicTarget;
  upvotes: number;
  comments: number;
  voters: string[];           // FICTIONAL fan names (subset shown)
  /** A subset of `comments`, shown in the click-in. Never longer than it. */
  discussion: TopicComment[];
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
  /**
   * The guest's REAL dLogos speaker page, or null when they have none. Never
   * guessed: a link to a page that does not exist is worse than no link.
   */
  guestProfileUrl: string | null;
  artworkUrl: string;         // RAW per-episode art; proxy at render
  listenUrl: string;          // the episode's real audio URL from the feed
  /** Revealed once transcribed — varied per episode. */
  takeaways: number;
  chapters: number;
  transcribed: boolean;
  featured: boolean;
  hidden: boolean;
}

/** Where a sponsorship runs. Values are podcast-page or nomination names. */
export type SponsorStatus = "active" | "desired" | "ended";

/**
 * The commercial terms of one sponsorship. `grossCents` is everything the
 * sponsor paid across the whole run; the platform's share is DERIVED from
 * `feePct` (studioLogic.dealSplit) rather than stored, so gross, fee and what
 * the show keeps cannot drift apart.
 */
export interface SponsorDeal {
  startedOn: string;          // "March 2024"
  /** How long it has run, in the host's own terms. */
  lengthLabel: string;
  /** null while it is still running. */
  endedOn: string | null;
  grossCents: number;
  /** dLogos's cut, in percent. The same platform fee pledges carry. */
  feePct: number;
}

/**
 * The host's read on a finished sponsorship. `visibleToSponsor` is the whole
 * point of asking: a review the sponsor can see and one only the team sees are
 * different things to write.
 */
export interface SponsorReview {
  rating: number;             // 1-5
  note: string;
  visibleToSponsor: boolean;
}

/**
 * An inbound offer: a brand asking to back ONE of this show's open requests.
 * `nomination` always names a real row in `guests`, so an offer can never point
 * at a campaign the host cannot find.
 */
export interface SponsorProposal {
  id: string;
  brand: string;
  category: string;
  nomination: string;
  offerCents: number;
  /** What the money buys, in one line. */
  termLabel: string;
  note: string;
  receivedOn: string;
}

export type ProposalDecision = "accepted" | "declined";

/**
 * A sponsor's standing with the show's campaigns. Same shape as a cause's
 * relationship (see CauseSupportPost) but a different context, which is the
 * data-model note from the spec: one shape, two objects.
 */
export interface SponsorRelationship {
  supported: string[];    // nominations they have already backed
  considering: string[];  // nominations they are weighing
  invited: string[];      // nominations they have been invited to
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
  /** "desired" is a sponsor the host WANTS, labeled as such so it never reads as live. */
  status: SponsorStatus;
  /** Surfaces the sponsorship runs on. Empty for a desired sponsor with no plan yet. */
  surfaces: string[];
  /** The host's own note about the fit. */
  notes: string | null;
  relationship: SponsorRelationship;
  /** Terms. null for a sponsor nobody has signed, which has none. */
  deal: SponsorDeal | null;
}

/* ── Zeitgeist ─────────────────────────────────────────────────────────── */

export type ZeitgeistKind =
  | "event" | "guest_news" | "crisis" | "book" | "research" | "debate";

/** What a zeitgeist card offers to do about the thing it reports. */
export type ZeitgeistActionKind = "nomination" | "clip" | "topic" | "cause";

export interface ZeitgeistAction {
  id: string;
  kind: ZeitgeistActionKind;
  label: string;
  detail: string;
  /** kind "nomination": who the request would open for. */
  guestName?: string;
  /** kind "clip": a real row in `episodes`. */
  episodeId?: string;
  /** kind "clip": the caption, ready to post. */
  caption?: string;
  /** kind "topic": a real row in `topics`. */
  topicId?: string;
  /** kind "cause": a real row in `causes`. */
  causeId?: string;
}

/**
 * One thing happening in the world, ranked by what it has to do with THIS
 * show. Every item is a DEMO SCENARIO, chipped as such on the card: the studio
 * reads no news feed, and reporting an invented event as fact is the one thing
 * this surface must not do.
 */
export interface ZeitgeistItem {
  id: string;
  kind: ZeitgeistKind;
  headline: string;
  summary: string;
  /** Why it lands on this show in particular. */
  whyRelevant: string;
  /** Relevance to this podcast, 0-100. Illustrative. */
  relevance: number;
  /** How long it stays worth acting on. */
  timeliness: string;
  actions: ZeitgeistAction[];
}

/* ── Amplify ───────────────────────────────────────────────────────────── */

/** A paid placement on dLogos. Demo pricing, labeled where it renders. */
export interface PromoPlacement {
  id: string;
  name: string;
  surface: string;        // where it appears
  reach: string;          // audience line, illustrative
  priceCents: number;
  unit: string;           // "per week", "per edition"
  inventory: string;      // honest scarcity line
}

/** What a comparable show did, and what came of it. Illustrative. */
export interface PeerMove {
  id: string;
  show: string;           // a real show name
  move: string;
  outcome: string;
}

/** Demand for a guest ACROSS dLogos, not on this show. */
export interface HotGuest {
  id: string;
  name: string;
  votes: number;          // platform-wide, so bigger than this show's own counts
  reason: string;
}

/** A clip this show could cut, tied to a real episode and a live argument. */
export interface ClipIdea {
  id: string;
  episodeId: string;      // a real row in `episodes`
  topic: string;
  caption: string;        // ready to post
}

/* ── Episodes v2 ───────────────────────────────────────────────────────── */

/**
 * A moment inside a real episode. The text DESCRIBES the moment rather than
 * quoting it: a fabricated quotation attributed to a real guest is the one
 * thing this prototype must never ship.
 */
export interface ClipSegment {
  id: string;
  episodeId: string;
  timestamp: string;
  duration: string;
  kind: string;           // "Socratic question", "Emotionally intelligent response"
  moment: string;
  /** true → rendered blurred behind the Premium unlock. */
  premium: boolean;
}

/* ── Network ───────────────────────────────────────────────────────────── */

/** Another show worth knowing. Real show names, illustrative fit figures. */
export interface PeerPodcast {
  id: string;
  name: string;
  host: string;
  category: string;
  fansLabel: string;      // illustrative size, as a label not a number we assert
  overlapPct: number;     // audience overlap with this show, illustrative
  note: string;           // why this pairing, in one line
}

/* ── Notifications ─────────────────────────────────────────────────────── */

export type InboundKind = "guest_request" | "milestone" | "sponsor" | "topic";

export interface InboundNotice {
  id: string;
  kind: InboundKind;
  dateLabel: string;
  title: string;
  detail: string;
  actionLabel: string;
  /** Where the action takes the team. */
  targetTab: StudioTabId;
}

/** An outbound message the host can send. Tokens as in OutreachTemplate. */
export interface PushTemplate {
  id: string;
  label: string;
  body: string;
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
  id: string;
  channel: OutreachChannel;    // channel is picked FIRST and shapes the body
  tone: OutreachTone;
  label: string;
  /** Tokens: {{guest}} {{podcast}} {{host}} {{votes}} {{topQuestion}} */
  body: string;
}

/**
 * The headline stat spread over its window. `buckets` and `bucketLabels` are
 * the same length, so the peak's label is READ from the series rather than
 * stored beside it and left to drift when a bucket changes.
 */
export interface VoteTrendSeries {
  buckets: number[];
  bucketLabels: string[];
  /** What one bucket covers, for the axis caption. */
  bucketWord: string;
}

export type ActivityKind = "vote" | "topic" | "pledge" | "share" | "follow" | "sponsor";

export interface ActivityItem {
  id: string;
  dateLabel: string;          // "2h ago", "Jul 28"
  kind: ActivityKind;
  text: string;               // "Renata C. voted for Evan Spiegel"
  // v2: the caret expands onto these.
  actor: string;              // fan display name
  when: string;               // exact timestamp line
  context: string;            // who they are / cross-podcast context
  ctaLabel: string;           // the one contextual action offered
}

export interface ShareAsset {
  id: string;
  label: string;              // "Bio line", "Show-notes blurb", "X post: vote push"
  body: string;               // the copyable text
  /**
   * Two or three more of the SAME kind of asset. The card shows `body`; opening
   * it shows these, so a host picks a wording rather than accepting the first.
   */
  variants: string[];
}

/* ── Team permissions ──────────────────────────────────────────────────── */

export type TeamRole = "Owner" | "Producer" | "Editor";

/** What one teammate can reach. `areas` are PermissionGroup ids, not tab ids. */
export interface MemberAccess {
  role: TeamRole;
  areas: string[];
}

/* ── Integrations ──────────────────────────────────────────────────────── */

export type IntegrationCategory = "Hosting" | "Listening" | "Outreach" | "Social" | "Records";

/**
 * A tool the show already runs. We host no third-party logo, so every row
 * renders as a monogram tile: the same honesty rule the sponsor cards follow.
 */
export interface Integration {
  id: string;
  name: string;
  category: IntegrationCategory;
  /** What connecting it would do, in one line. */
  detail: string;
  /** true → ships connected, so the tab has both states from first paint. */
  connected: boolean;
}

/* ── Onboarding: the beneficiary directory ─────────────────────────────── */

/**
 * Organisations a host can search at onboarding. Vetting is what makes a row
 * here different from a typed name, so the two paths are kept separate: pick
 * one of these, or request a name we then check.
 */
export interface BeneficiaryOption {
  id: string;
  name: string;
  mission: string;
  /** Same rule as Cause.orgs: real every.org rows, or an empty list. */
  orgs: PartnerOrg[];
}

/* ── Go-to-market plan (appears once a request is moving) ──────────────── */

/** Someone worth telling before the episode records. FICTIONAL, labeled. */
export interface GtmCatalyst {
  id: string;
  name: string;
  role: string;
  why: string;
}

/** One dated move in the run-up. */
export interface GtmTimelineEntry {
  id: string;
  when: string;               // "T-4 weeks", "Live"
  asset: string;              // what goes out
  detail: string;             // what it is for
}

export interface StudioData {
  podcast: StudioPodcast;
  /** Whole fan base, incl. everyone outside the leaderboard's top rows. */
  totalFans: number;
  otherPodcasts: StudioPodcast[];   // 1 extra entry so the switcher is demonstrable
  stats: Record<StatPeriod, PeriodStats>;
  /**
   * The headline stat, spread over the window it covers. Its buckets SUM to
   * `stats[period].votes` (asserted in dataArithmetic.test.ts) rather than
   * being a second figure kept in step by hand, so a host who reads the curve
   * and a host who reads the number are reading the same thing.
   */
  voteTrend: Record<StatPeriod, VoteTrendSeries>;
  activity: ActivityItem[];         // 8-10 rows
  guests: GuestRequest[];           // 8-10 rows, mixed statuses
  fans: FanRow[];                   // 10-12 rows incl. 1 anonymous aggregate
  causes: Cause[];                  // 6 available causes
  selectedCauseIds: string[];       // initial selection (1-3)
  suggestedCauses: SuggestedCause[];   // MOCK — what dLogos would propose
  milestones: Milestone[];          // initial ladder (show-wide + per nomination)
  suggestedMilestones: SuggestedMilestone[]; // canned rungs the host can accept
  pledges: PledgeSummary;
  campaigns: CampaignMoney[];       // per-nomination money and page views
  impactMoments: ImpactMoment[];    // the year, with releases attached
  impactCards: ImpactCard[];        // copy blocks fans can be handed
  socialImpressions: SocialImpressions;
  moneyFaq: FaqEntry[];             // "How the money moves"
  topics: TopicRow[];               // 8-10 rows, both types
  /**
   * The one hand-written sentence in the Topics summary: what THIS board is
   * arguing about. It lives here rather than in TopicsTab because it is a
   * claim about these rows, and a claim about the rows stranded in a component
   * is the line a reskin forgets (it did once).
   */
  topicsInsight: string;
  pageSections: PageSection[];      // mirrors the real podcast page sections
  socialLinks: SocialLink[];
  heroTitle: string;
  heroDescription: string;
  boostEnabled: boolean;
  pledgeEnabled: boolean;
  suggestedGuests: SuggestedGuest[];   // MOCK, with illustrative heat scores
  suggestedMessages: SuggestedMessage[]; // MOCK drafts for the fans deck
  wallPosts: WallPost[];               // MOCK public posts about the show
  videoAsks: VideoAskRow[];            // MOCK — who was asked for a video
  beneficiaryDirectory: BeneficiaryOption[]; // MOCK — searchable at onboarding
  integrations: Integration[];         // MOCK — the tools the show runs
  gtmCatalysts: GtmCatalyst[];         // MOCK — who to tell before a recording
  gtmTimeline: GtmTimelineEntry[];     // MOCK — the run-up, week by week
  episodes: EpisodeRow[];           // REAL episodes; statuses are fictional
  clips: ClipSegment[];             // one sample + the premium set
  sponsors: Sponsor[];              // the show's existing sponsors
  sponsorProposals: SponsorProposal[]; // MOCK — inbound offers on open requests
  sponsorNetwork: NetworkSponsor[]; // MOCK — the dLogos sponsor network pitch
  zeitgeist: ZeitgeistItem[];       // MOCK scenarios, ranked by relevance
  studioFaq: FaqEntry[];            // "Running the studio" — FAQs tab
  placements: PromoPlacement[];     // MOCK pricing for dLogos placements
  peerMoves: PeerMove[];            // MOCK — what comparable shows ran
  hotGuests: HotGuest[];            // MOCK — platform-wide demand
  clipIdeas: ClipIdea[];            // MOCK — clip suggestions off real episodes
  peerPodcasts: PeerPodcast[];      // MOCK — the network tab's roster
  inbound: InboundNotice[];         // MOCK — the team's notification feed
  pushTemplates: PushTemplate[];    // MOCK — outbound message drafts
  team: TeamMember[];               // FICTIONAL — producers are the primary users
  checklist: ChecklistItem[];       // 5 items, 2 pre-done
  outreachTemplates: OutreachTemplate[]; // exactly 3, one per tone
  shareAssets: ShareAsset[];        // 4-5
  widgetSnippet: string;            // the <script> embed block
  /** Where the snippet is live. Votes sum EXACTLY to the widget's own total. */
  widgetDomains: WidgetDomain[];
}

/**
 * One page the vote widget is installed on, and what it took through.
 *
 * A HOST, not a guest: the widget panel answers "where is this thing running",
 * which the show's own domains say and a list of guest names does not — those
 * names are already the board directly above it.
 */
export interface WidgetDomain {
  id: string;
  /** Bare host + path, no scheme: "wearelatech.com/podcast". */
  host: string;
  votes: number;
}

/**
 * Every section that EXISTS. Permissions, notification targets and search all
 * reason about this list: a tab we are not currently showing is still a place
 * a teammate can be granted or denied, and still a real destination for a
 * notice.
 */
export const ALL_STUDIO_TAB_IDS: StudioTabId[] = [
  "overview", "guests", "fans", "pledges", "topics", "zeitgeist", "episodes", "page",
  "amplify", "network", "notifications", "integrations", "sponsors", "settings", "faqs",
];

/**
 * The nine sections v4 SHIPS — the tab strip, in order. All nine fit the
 * strip with no fold or expander; if a tenth is added and the strip would
 * scroll, that is a StudioShell layout concern, not this list's.
 *
 * The other six are commented rather than deleted: their components, data
 * and permissions are all still here, so putting one back is uncommenting a
 * line rather than rebuilding it. The page's `parseTab` coerces any id missing
 * from this list back to Overview rather than rendering a blank surface.
 *
 * Settings and FAQs used to be one tab; they are split so "what does this
 * cost / who has access" and "what do I ask" are two different reading
 * intents rather than one long scroll.
 */
export const STUDIO_TAB_IDS: StudioTabId[] = [
  "overview", "guests", "fans", "topics", "episodes", "page", "integrations", "settings", "faqs",
  // "pledges", "zeitgeist", "amplify", "network", "notifications", "sponsors",
];

export const STUDIO_TAB_LABELS: Record<StudioTabId, string> = {
  overview: "Overview",
  guests: "Guest Requests",
  fans: "Fans",
  pledges: "Pledges & Causes",
  topics: "Topics & Questions",
  zeitgeist: "Zeitgeist",
  episodes: "Episodes",
  page: "Your Page",
  amplify: "Amplify",
  network: "Network",
  notifications: "Notifications",
  integrations: "Integrations",
  sponsors: "Sponsors",
  settings: "Settings",
  faqs: "FAQs",
};
