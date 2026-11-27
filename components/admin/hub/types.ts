// components/admin/hub/types.ts
//
// The Admin Hub's canonical shapes (spec §4). Sections consume these and a
// HubDataSource; they never know whether the source is the mock (phase 1) or
// live (phase 3). Every count that a read did not supply is `null`, never 0.

import type { CandidateFamily } from "@/lib/share-templates/shared/families";
import type { ShareOverrides } from "@/lib/share-templates/effectiveImages";
import type { ShareImageKey, ShareTheme } from "@/lib/share-templates/registry";
import type { Envelope } from "@/types/api";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import type { PodcastManager, HubViewer } from "@/services/podcasts";
import type { AdminBeneficiaryAssignment } from "@/hooks/usePledges";
import type { BeneficiaryChosenBy, VerifiedOrganization } from "@/interfaces/pledge";
import type { NominationPledgeOverride, NominationPledging } from "@/lib/pledging/pledgeSwitch";
import type { AdminCatalystRow, InviteResult } from "@/services/catalysts/types";

/** A person with hub access to one podcast — the service's own shape, not a copy. */
export type HubManager = PodcastManager;
export type { HubViewer };
import type { HubEntity, HubEntityKind } from "@/lib/adminHub/entity";
export type { HubEntity, HubEntityKind, HubPodcastRef, HubSpeakerRef } from "@/lib/adminHub/entity";
import type { HubNote, HubSeedingStatus, HubOverview, HubProfileView, HubUploadSlot, HubPost, HubMilestoneView, HubLink, HubAliasCheck } from "@/services/admin/hub/types";
export type {
  HubAliasCheck,
  HubLink,
  HubMilestoneRuleState,
  HubMilestoneView,
  HubNote,
  HubOverview,
  HubPost,
  HubPostStatus,
  HubProfileView,
  HubSeedingSection,
  HubSeedingStatus,
  HubStat,
  HubUploadSlot,
} from "@/services/admin/hub/types";
import type { SpinRound } from "@/services/spin/generate";
import type { SpinLane } from "@/lib/spin/research/lanes";
export type { SpinLaneResult, SpinRound } from "@/services/spin/generate";


export type HubSectionId =
  | "overview"
  | "seed"
  | "manage"
  | "causes"
  | "catalysts"
  | "share"
  | "milestones"
  | "compose"
  | "tools";
/**
 * Rail order. Causes sits beside Manage page: both set up what the page offers a fan.
 * Catalysts follows: the people outreach invites to champion the nomination.
 */
export const HUB_SECTION_IDS: readonly HubSectionId[] = [
  "overview",
  "seed",
  "manage",
  "causes",
  "catalysts",
  "share",
  "milestones",
  "compose",
  "tools",
];



// ── Overview ────────────────────────────────────────────────────────────────
/** A nomination's pledging switches and what fans get (lib/pledging/pledgeSwitch.ts). */
export type HubNominationPledging = NominationPledging;

// ── Share cards ─────────────────────────────────────────────────────────────
/**
 * One tile of the candidates gallery: a family (or one tone of the
 * nomination-default family) with the data it draws. The section decides
 * per-tile whether `availability()` offers it and applies the admin's
 * overrides on top; the item here is the page's own facts, nothing else.
 */
/** The register's own family shape (lib/canvas-share/candidates/families.ts),
 *  aliased so the hub and the public share sections cannot describe a family
 *  differently. */
export type HubCandidateFamily = CandidateFamily & {
  /**
   * False when the server, which draws a posted card (`composeShareCardAction`), cannot
   * state this family: it reads a page's base facts only (the pair, the count, recent
   * voters, the heading), so a family built from browser-read facts (voices, a question,
   * a catalyst, ...) withholds there. Absent: postable whenever it is available.
   */
  composable?: boolean;
};
/**
 * The SAME four keys the resolver honours — aliased, not re-declared. It was a
 * three-key copy, so `sponsorLogoUrl` was unexpressible in the hub while
 * `effectiveImages` happily applied one, and nothing could have caught the gap:
 * a narrower type is a legal argument, so tsc had nothing to complain about.
 */
export type HubShareOverrides = ShareOverrides;
export interface HubCardGallery {
  /** The entity kind's candidate families, in gallery order (before overrides). */
  families: HubCandidateFamily[];
  uploads: HubUploadSlot[];
  /** Persisted overrides (page_config.share_overrides); empty object when none. */
  overrides: HubShareOverrides;
}

// ── Milestones ──────────────────────────────────────────────────────────────
export interface HubMilestoneOverridePatch { override?: string | null; muted?: boolean }
/**
 * `cardUrl` is a public image (an uploaded custom slot). `cardImage` is a registry
 * card the server draws for the post (`composeShareCardAction`); the post waits
 * until it exists. At most one of the two is set.
 */
export interface HubPostInput {
  text: string;
  cardUrl: string | null;
  cardImage?: HubCardImage | null;
  ruleKey: MilestoneRuleKey | null;
  test: boolean;
}
export interface HubPostResult { post: HubPost; message: string }

// ── Notes ───────────────────────────────────────────────────────────────────

// ── URL aliases ─────────────────────────────────────────────────────────────
// ── Causes (pledge beneficiaries) ───────────────────────────────────────────
/**
 * A nomination's causes: the up-to-three organizations a fan can pledge to on it
 * (`nomination_beneficiaries`, set through `/api/v2/admin/pledges/beneficiaries`).
 * Rows are that route's own shape, aliased rather than re-declared, so the hub and
 * the /admin pane read one definition.
 */
export type HubCause = AdminBeneficiaryAssignment;
export interface HubCauses {
  /**
   * Whose causes these are. `show`: a podcast's default rows (`nominee_profile_id` NULL),
   * which every nomination on the show without causes of its own falls back to.
   * `nomination`: one nomination's own rows.
   */
  scope: "show" | "nomination";
  /** This entity's own rows, any slot: the show's defaults, or the nomination's. */
  causes: HubCause[];
  /**
   * The show-level default rows (`nominee_profile_id` NULL). A nomination with no
   * causes of its own falls back to these, so the section names them.
   */
  showDefaults: HubCause[];
  /** On a show: how many of its nominations set their own causes and so ignore these. 0 on a nomination. */
  nominationsWithOwnCauses: number;
  /** `podcasts.page_config.pledge_enabled`; null when the read did not answer. */
  pledgeEnabled: boolean | null;
}
export interface HubCauseInput { position: number; organizationId: string; chosenBy: BeneficiaryChosenBy }
export type HubCauseOrganization = VerifiedOrganization;

// ── Catalysts ───────────────────────────────────────────────────────────────
/** One person invited to champion a nomination, or championing it (services/catalysts/admin.ts). */
export type HubCatalyst = AdminCatalystRow;
/** Invite by the person's own post (preferred: the page quotes it) or by their X handle. */
export interface HubCatalystInviteInput {
  postUrl?: string;
  handle?: string;
}
/** The invite, with the link and reply draft to send, and the route's own sentence. */
export interface HubCatalystInvite extends Omit<InviteResult, "madePerson"> {
  message: string | null;
}

// ── Tools ───────────────────────────────────────────────────────────────────
export type HubToolGroup = "content" | "people" | "votes" | "toggles";
export interface HubTool { id: string; label: string; group: HubToolGroup; description: string }
export interface HubToolCapabilities { tools: HubTool[]; open: (toolId: string) => void }
/**
 * A live page's own admin tools (phase 4). The hub does not re-mount Seed, Manage
 * or any of the rest: `AdminEditButton` owns those modals, so it hands the mount
 * this host and the Tools section drives it.
 *
 * `available` is the filter, not a hint. The registry says which tools APPLY to a
 * kind; this says which ones THIS page can really open, and the difference is the
 * page's own gates — a nominee Manage can't name, a toggle the pencil renders as a
 * live switch. A tool the host does not list is not rendered, because a hub button
 * that opens nothing reads as a broken page rather than as a withheld tool.
 */
export interface HubToolHost {
  available: readonly string[];
  /** False when the host could not open it after all; the section then says so. */
  open: (toolId: string) => boolean;
}

// ── Share images ────────────────────────────────────────────────────────────
/** A registry card, by identity: what the composer asks the server to draw. */
export interface HubCardImage { image: ShareImageKey; theme: ShareTheme }

/** One stored image of the page, as an SEO tile shows it. */
export interface HubStoredImage extends HubCardImage {
  /** The `?t=` token, and the value an SEO default saves ("gh", "gdd"). */
  token: string;
  label: string;
  /** Its public URL, to poll and then show; null when the server has nothing to draw. */
  url: string | null;
}

type ShareTicket = { url: string | null; token: string | null; requestedAt: string };
type HubRef = { kind: HubEntityKind; podcastId?: string; profileId?: string };

/**
 * The share-image Server Actions (`app/_shared/share/shareImageActions.ts`), handed in
 * by the App Router mount (`app/_shared/islands/AdminHubHost`). Every one is fire and
 * forget: it returns the image's URL at once and the hub polls it
 * (`waitForShareImage`). Absent (a hub mounted outside the App Router): the stored
 * images say to open the hub on the page.
 */
export interface HubShareActions {
  regenerate(ref: HubRef, image: ShareImageKey, theme?: ShareTheme): Promise<Envelope<ShareTicket>>;
  compose(ref: HubRef, image: ShareImageKey, theme?: ShareTheme): Promise<Envelope<{ url: string; requestedAt: string }>>;
}

// ── The seam ────────────────────────────────────────────────────────────────
export interface HubDataSource {
  overview(entity: HubEntity): Promise<HubOverview>;
  /**
   * Force which view renders at a speaker entity's URL, or `null` to go back
   * to auto. Writes through the SAME section the Manage page's Page Layout
   * card uses (speaker_page_layout, via /api/v2/admin/manage) — one writer for
   * profiles.page_config.view_override, not two.
   */
  saveProfileView(entity: HubEntity, value: HubProfileView): Promise<void>;
  /**
   * Turn pledging on or off for every nomination on a podcast entity. Writes through
   * the SAME section the Manage page's Page Layout card uses (page_layout, a merge
   * into podcasts.page_config), so `pledge_enabled` keeps one writer.
   */
  savePledgeEnabled(entity: HubEntity, value: boolean): Promise<void>;
  /**
   * A nomination entity's own pledging override: true / false override the show, null goes
   * back to the show's switch. Admins only (PATCH /api/v2/admin/pledges/switches, its one
   * writer).
   */
  saveNominationPledgeOverride(entity: HubEntity, value: NominationPledgeOverride): Promise<void>;
  seeding(entity: HubEntity): Promise<HubSeedingStatus>;
  cards(entity: HubEntity): Promise<HubCardGallery>;
  saveUpload(entity: HubEntity, slot: number, file: File): Promise<void>;
  removeUpload(entity: HubEntity, slot: number): Promise<void>;
  saveCarousel(entity: HubEntity, slots: number[]): Promise<void>;
  saveShareOverrides(entity: HubEntity, overrides: HubShareOverrides, persist: boolean): Promise<void>;
  /**
   * The page's og-eligible images in one theme (`seoDefaultChoices`, the registry's
   * `role: "og"` entries): each one's deterministic address, in registry order.
   * Asks nothing of the server: opening the hub never generates an image.
   */
  storedShareImages(entity: HubEntity, theme: ShareTheme): Promise<HubStoredImage[]>;
  /** Asks the server to draw one stored image again now; resolves with the URL to poll. */
  regenerateShareImage(entity: HubEntity, image: ShareImageKey, theme: ShareTheme): Promise<string>;
  milestones(entity: HubEntity): Promise<HubMilestoneView>;
  saveMilestoneOverride(entity: HubEntity, ruleKey: MilestoneRuleKey, patch: HubMilestoneOverridePatch): Promise<void>;
  post(entity: HubEntity, input: HubPostInput): Promise<HubPostResult>;
  /**
   * Resolve an `ambiguous` post by hand: the send left the worker and never
   * answered, and this is the admin saying which post on X it turned out to be.
   *
   * Both of these RESOLVE WITH THE ROUTE'S OWN MESSAGE rather than void. The
   * sentences are the point: "The poster will retry this one itself. Wait for it
   * to settle." is a different instruction from "Queued a new post", and a
   * section that toasted its own generic line would throw the difference away.
   */
  markPosted(entity: HubEntity, postId: string, tweetUrl: string): Promise<string>;
  /** Send a failed (or ambiguous) post's text again, as a new manual post. */
  retryPost(entity: HubEntity, postId: string): Promise<string>;
  notes(entity: HubEntity): Promise<HubNote[]>;
  addNote(entity: HubEntity, body: string): Promise<HubNote>;
  links(entity: HubEntity): Promise<HubLink[]>;
  /**
   * Advisory: the UNIQUE index is what actually decides, and `createAlias`
   * rejects a collision the check said was free. Asked on a debounce as the
   * admin types, so it answers `available: false` for a malformed candidate
   * rather than throwing.
   */
  checkAlias(entity: HubEntity, alias: string): Promise<HubAliasCheck>;
  createAlias(entity: HubEntity, alias: string): Promise<HubLink>;
  removeAlias(entity: HubEntity, alias: string): Promise<void>;
  /** Turn one of this page's links off (it keeps its name) or back on. */
  setAliasDisabled(entity: HubEntity, alias: string, disabled: boolean): Promise<HubLink>;
  /** Podcast entities only: who else can run this show's hub (`podcast_managers`). */
  managers(entity: HubEntity): Promise<HubManager[]>;
  /** Both resolve with the route's own sentence ("x@y.fm can now manage this podcast."). */
  addManager(entity: HubEntity, email: string): Promise<string>;
  removeManager(entity: HubEntity, email: string): Promise<string>;
  /**
   * Nomination entities only, and dLogos admins only (the route is `requireAdmin`;
   * access.ts keeps the section off a manager's rail). Reads and writes go through
   * the same route the /admin Pledges pane uses.
   */
  causes(entity: HubEntity): Promise<HubCauses>;
  /** The verified directory the add picker offers (eligibility is applied by the picker). */
  causeOrganizations(): Promise<HubCauseOrganization[]>;
  /** Fill a slot, or change a filled slot's Chosen by. Resolves with the route's sentence, if it wrote one. */
  saveCause(entity: HubEntity, input: HubCauseInput): Promise<string | null>;
  /** Resolves with the route's sentence. A cause pledges name is refused with the route's 409 message. */
  removeCause(entity: HubEntity, causeId: string): Promise<string | null>;
  /**
   * Nomination entities only, dLogos admins only (`/api/v2/admin/catalysts` is
   * `requireAdmin`; access.ts keeps the section off a manager's rail): the people invited
   * to champion it, and those who do, with the votes each brought.
   */
  catalysts(entity: HubEntity): Promise<HubCatalyst[]>;
  /** Invite someone; resolves with their invite link and a reply draft to post under their post. */
  inviteCatalyst(entity: HubEntity, input: HubCatalystInviteInput): Promise<HubCatalystInvite>;
  /** Mark a catalyst as championing (they said yes somewhere we cannot check) or take it back. */
  setCatalystChampion(entity: HubEntity, catalystId: string, champion: boolean): Promise<string | null>;
  /** Remove the row: their credit, their page's nomination and their rally link go. */
  removeCatalyst(entity: HubEntity, catalystId: string): Promise<string | null>;
  tools(entity: HubEntity): HubToolCapabilities;
  /**
   * Site-wide, admins only (the Tools section's Spin pairings panel): one round of new Spin pairings, up to three
   * lanes at once, about three minutes. Rejects with a sentence when the whole round could not run (session,
   * not an admin, not configured); a lane's own failure is in its result.
   */
  spinRound(lanes: SpinLane[]): Promise<SpinRound>;
  /** Human label the shell shows next to the entity ("Mock data (snapshot 2026-08-17)" or null when live). */
  sourceLabel: string | null;
}

// ── Entity search (the /admin Hub tab and the prototype) ────────────────────
export interface HubSearchSource {
  search(kind: HubEntityKind, query: string): Promise<HubEntity[]>;
}
