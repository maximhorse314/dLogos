import type { IdRef } from "@/db/bundle";
import type { PledgeStats } from "@/interfaces/pledge";
import type { NominationPageConfig } from "@/schemas/admin-ops/podcastNominationMetadata";
import type { PersonRow } from "@/services/profiles/types";

/** The cheap read behind a nomination page's 404 decision and `<head>`: index lookups only. */
export interface NominationGate {
  podcastId: string;
  nomineeProfileId: string;
  /** Admin-bypassable, so the caller decides (lib/nomination/hiddenGate.ts). */
  hidden: boolean;
  podcastName: string | null;
  nomineeFirstName: string | null;
  nomineeLastName: string | null;
  nomineeXHandle: string | null;
  signatureCount: number;
}

export interface NominationPair {
  podcastSlug: string;
  nomineeSlug: string;
}

/**
 * One nomination by its ids: what every bundle, runner and action of the nomination page takes. The
 * page resolves them from its slugs once per request (the core read); nothing downstream re-resolves.
 */
export interface NominationIds {
  podcastId: string;
  nomineeProfileId: string;
}

/**
 * The pair's ids as a builder filters on them: values in hand (`NominationIds`), or expressions the
 * statement resolves from the slugs in its own CTE (`pairKeys`), so a page read needs no earlier read.
 */
export interface NominationKeys {
  podcastId: IdRef;
  nomineeProfileId: IdRef;
}

/** The older name of `NominationIds` (same shape), kept while its callers move over. */
export type NominationSubject = NominationIds;

/** The live numbers a page reads per request (`getNominationCounts`). */
export interface NominationCounts {
  signatureCount: number;
}

export interface NominationShareCard {
  slot: number;
  imageUrl: string;
  /** The admin's carousel position, or null. */
  heroOrder: number | null;
}

// ─── The nomination page's bundles (ports of `get_nomination_page_*`) ─────────

/** A row in the snake_case keys the page's mappers and components read. */
export type JsonRow = Record<string, unknown>;

/** A `nomination_sponsors` row as the core bundle's `sponsors` carries it. `tier` lives in `metadata`. */
export interface NominationSponsor {
  id: string;
  name: string;
  logo_url: string | null;
  link: string | null;
  accent_color: string | null;
  tagline: string | null;
  comment: string | null;
  metadata: Record<string, unknown> | null;
  sort_order: number | null;
}

/** Section id → visible: the caller's defaults overlaid with the nomination's `page_config`. */
export type SectionVisibility = Record<string, boolean>;

/** The pair, plus the section defaults its bundles resolve visibility against. */
export interface NominationPageQuery extends NominationPair {
  sectionDefaults: Record<string, boolean>;
}

/** One signer's money on the pair: the summed cents and when they last gave (the boost's `paid_at`,
 *  the pledge row's `created_at`), so a list stamps the money with its own time, not the vote's. */
export interface SignerMoney {
  cents: number;
  lastAt: string | null;
}

/** Signer profile id → their money, for the signers with a paid boost / a named pledge on the pair. */
export interface SignerMoneyFlags {
  boosted: Map<string, SignerMoney>;
  pledged: Map<string, SignerMoney>;
}

/** The show's money switches the supporter rows' flags obey: `boost_enabled`, the nomination's pledging. */
/** What a Server Action re-decides for the pair it is bound to (`pairGateQuery`). */
export interface PairGate {
  /** The pair's ids (a caller that named it by slugs learns them here, in the same statement). */
  ids: NominationIds;
  /** `page_config.hidden`: only an admin or the show's manager may see the pair. */
  hidden: boolean;
  /** The show's `page_config` (its `boost_enabled` decides the page's boost UI). */
  podcastConfig: { boost_enabled?: unknown } | null;
  /** The nomination's own `page_config` (its section switches), or null. */
  pageConfig: unknown;
  /** The supporter rows' money switches, as the core read decides them. */
  moneyFlagGates: MoneyFlagGates;
}

export interface MoneyFlagGates {
  boosted: boolean;
  pledged: boolean;
}

export interface NominationPageCoreBundle {
  podcast: JsonRow;
  nominee: JsonRow;
  /** Null when the pair has no signature (the page 404s). */
  nomination: JsonRow | null;
  signature_count: number;
  metadata: JsonRow | null;
  sections: SectionVisibility;
  share_templates: JsonRow[];
  sponsors: JsonRow[];
  host_profiles: JsonRow[];
  shares_count: number;
  page_views_count: number;
  pledge_stats: PledgeStats | null;
  pledge_enabled: boolean;
  /** The supporter rows' money switches, for the bundles that take the pair's ids from here. */
  money_flag_gates: MoneyFlagGates;
}

/** First-page sizes; any left out takes the bundle's default. */
export interface NominationPageSectionLimits {
  topics?: number;
  signatures?: number;
  featured_signatures?: number;
  videos?: number;
}

/** The sections bundle's input: the pair as the page names it (slugs) or ids, and the section defaults its visibility resolves against. */
export interface NominationPageSectionsQuery {
  pair: NominationIds | NominationPair;
  sectionDefaults: Record<string, boolean>;
  limits?: NominationPageSectionLimits;
}

export interface NominationPageSectionsBundle {
  topics: JsonRow[];
  questions: JsonRow[];
  total_topics: number;
  total_questions: number;
  signatures: JsonRow[];
  total_signatures: number;
  featured_signatures: JsonRow[];
  total_featured_signatures: number;
  videos: JsonRow[];
  total_videos: number;
  sections: SectionVisibility;
  limits: Required<NominationPageSectionLimits>;
}

export interface NominationPageDiscoveryBundle {
  other_nominees: JsonRow[];
  cross_podcast_votes: JsonRow[];
  limits: { other_nominees: number; cross_podcast: number };
}

/** The viewer bundle's input: the pair's ids and the show's `boost_enabled` (from `core`), the verified viewer. */
export interface NominationViewerQuery {
  /** The pair as the page names it (slugs) or ids; resolved, with the show's boost switch, in the statement. */
  pair: NominationIds | NominationPair;
  profileId: string | null;
  email: string | null;
}

/** What the page's viewer holes render for the signed-in viewer (`getNominationViewer`, one statement). */
export interface NominationViewerBundle {
  signature: JsonRow | null;
  profile: JsonRow | null;
  signer_stats: JsonRow | null;
  invite_code: string | null;
  /** Their paid boosts on the pair, in cents (0 while the show takes none). */
  boost_cents: number;
  /** They starred the pair. */
  favorited: boolean;
}

// ─── The pair, page details, updates, lists ───────────────────────────────────

/** A resolved nomination: the show's id and slug and the person a URL or a request named. */
export interface ResolvedPair extends NominationSubject {
  podcastSlug: string;
  nominee: PersonRow;
}

/** A hidden nomination (`page_config.hidden`), with both slugs for the reads SQL cannot filter yet. */
export interface HiddenPair extends NominationSubject {
  podcastSlug: string | null;
  nomineeSlug: string | null;
}

/** Who edits a nomination page, as `guard` established them (the hub's verified token). */
export interface PageEditor {
  profileId?: string | null;
  email: string | null;
}

/** A nomination page's details (`podcast_nomination_metadata`), in its column names. */
export interface NominationMetadata {
  /** "" when none were written yet. */
  id: string;
  podcast_id: string;
  nominee_profile_id: string;
  why_this_matters: string | null;
  hook: string | null;
  custom_title: string | null;
  sources: { title: string; url: string; source?: string }[];
  tags: string[];
  nomination_status: string;
  status_url: string | null;
  status_note: string | null;
  page_config: NominationPageConfig | null;
  created_at: string | null;
  updated_at: string | null;
}

/** One update on a nomination page. */
export interface NominationUpdate {
  id: string;
  podcast_id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface NominationUpdatesPage {
  updates: NominationUpdate[];
  /** Every update on the nomination, not just the page. */
  total: number;
}

/** The nomination lists' options (`listPodcastNominations`, `listSpeakerNominations`). */
export interface NominationListQuery {
  /** `votes` (default): most signatures; `recent`: most in `recentDays`; `newest`: latest first vote; `latest`: latest vote. */
  sort?: "votes" | "recent" | "newest" | "latest";
  /** The window `recentVotes` counts over (all-time `votes` stay); 0 recent votes without one. */
  recentDays?: number | null;
  /** At most 500; 100 by default. */
  limit?: number;
  /** Opt-in per row: the newest N public signatures (at most 12). */
  include?: { signatures?: number };
}

/** A public signature as a list row carries it: the name its signer chose, never a private one. */
export interface NominationListSignature {
  id: string;
  name: string;
  comment: string | null;
  createdAt: string | null;
  signer: { id: string; slug: string | null; imageUrl: string | null } | null;
}

export interface NominationListRow {
  podcast: { id: string; slug: string; name: string; imageUrl: string | null };
  nominee: {
    id: string;
    slug: string | null;
    /** Bare and lowercase, "" without one: display only. */
    xHandle: string;
    name: string;
    firstName: string | null;
    lastName: string | null;
    imageUrl: string | null;
    bio: string | null;
    followers: number | null;
    /** Stored category slugs (the shown category is the show's ∩ these). */
    categories: string[];
  };
  /** Every signature on the nomination, public and private. */
  votes: number;
  /** Signatures inside `recentDays`. */
  recentVotes: number;
  firstVoteAt: string | null;
  lastVoteAt: string | null;
  status: { status: string; url: string | null; note: string | null };
  /** The nominee's latest public appearance on this show (the podcast index), or null. */
  appearance: NominationAppearance | null;
  tags: string[];
  signatures?: NominationListSignature[];
}

/** An episode of the show the nominee appeared on (`services/podcastIndex` `latestAppearancePerPair`). */
export interface NominationAppearance {
  podcastSlug: string;
  episodeSlug: string;
  title: string;
  publishedAt: string | null;
}

export interface NominationList {
  rows: NominationListRow[];
  /** The show's nominees (`listPodcastNominations`) or the person's shows (`listSpeakerNominations`), hidden ones left out. */
  total: number;
}

export interface SpeakerStats {
  /** Shows the person is nominated on. */
  activeNominations: number;
  /** Every signature, private ones included (counted, never named). */
  totalSignatures: number;
  /** Distinct fans (a profile, else an address). */
  fanCount: number;
}

/** A Featured Fan: a profile and how many of the person's nominations it signed publicly. */
export interface SpeakerTopFan {
  profileId: string;
  slug: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string | null;
  signatureCount: number;
}

/** A person on a "Trending nominees" card: the nominee, or the newest public voter. */
export interface RecentVotePerson {
  id: string;
  firstName: string | null;
  lastName: string | null;
  xHandle: string | null;
  username: string | null;
  slug: string | null;
  imageUrl: string | null;
}

/** One "Trending nominees" card (`listRecentlyVotedNominations`). */
export interface RecentlyVotedNomination {
  podcast: { id: string; slug: string | null; name: string | null; imageUrl: string | null };
  /** The signature's handle column, kept for the card's legacy URL fallback (display only). */
  xHandle: string | null;
  nominee: RecentVotePerson | null;
  /** Votes among the scanned window, private ones included. */
  votes: number;
  lastVoteAt: string | null;
  /** The newest vote's voter when that vote is public; null otherwise. */
  lastVoter: RecentVotePerson | null;
}
