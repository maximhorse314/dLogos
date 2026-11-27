/** Types owned by the catalyst claim service (docs/routes/catalyst-claim.md). */
import type { RecordedVote } from "@/services/votes";
import type { PersonRow as ProfileRow } from "@/services/profiles";
import type { ResolvedPage } from "@/services/shareCards/types";
import type { PledgeOfferInput } from "@/services/pledges/beneficiaryReads";

export interface CatalystPerson {
  profileId: string;
  name: string;
  /** Canonical `@lowercase`, or null for someone with no X handle. */
  handle: string | null;
  slug: string | null;
  /** As stored: a full URL, a storage filename or a site path. Resolve before rendering. */
  imageUrl: string | null;
  bio: string | null;
  /** Someone has signed in as this profile (`profile_type = 'user'`); a catalyst we made from X is reserved until then. */
  hasAccount: boolean;
}

/** The person's own post asking for the conversation. */
export interface CatalystPost {
  url: string;
  text: string;
  postedAt: string | null;
}

export interface CatalystMark {
  id: string;
  name: string;
  slug: string | null;
  imageUrl: string | null;
}

export interface CatalystVoterFace {
  name: string;
  imageUrl: string;
}

/** One nomination this person started or champions, with the facts the page states. */
export interface CatalystNomination {
  /** nomination_catalysts.id */
  catalystId: string;
  podcast: CatalystMark;
  nominee: CatalystMark & { handle: string | null };
  /** `/podcasts/<show slug>/guests/<nominee slug>` */
  nominationPath: string;
  post: CatalystPost | null;
  invitedAt: string | null;
  claimedAt: string | null;
  claimSource: "x" | "admin" | null;
  /** Under "Championed by": claimed, or marked by ops as backing it. */
  champion: boolean;
  /** Their place on this nomination's catalyst list, in the order we added them (the card's "No."). */
  catalystNumber: number;
  refCode: string | null;
  voteCount: number;
  votesThisWeek: number;
  /** Votes cast on or after the date of their post; null without a dated post. */
  votesSinceAsked: number | null;
  /** Questions and topics fans wrote (AI-seeded ones are not counted). */
  fanTopicCount: number;
  /** Votes cast through this catalyst's links, never their own. */
  broughtCount: number;
  /** The next vote goal (lib/nomination/fomoMilestone). */
  goal: number;
  /** Recent public voters with a photo, for the face row. */
  recentVoters: CatalystVoterFace[];
}

/** The head of a catalyst page (`getCatalystPageHead`): what the hero, the card and the metadata state. */
export interface CatalystPageHead {
  person: CatalystPerson;
  /** The nomination the page leads with: the one the link names, else champions first, then the newest invite. */
  lead: CatalystNomination;
  /** Any nomination on the page claimed: the page may be indexed. */
  claimed: boolean;
  /** How many more nominations the page lists under "Also from" (`listCatalystPageOthers`). */
  others: number;
  /** The lead nomination's share-card page, for the og chain (null when it has none). */
  og: ResolvedPage | null;
  /** The lead nomination's pledge offer's facts (the Vote links the step the flow opens), read in the head's statement. */
  voteOffer: PledgeOfferInput | null;
}

/** Another nomination on the page ("Also from"), in the page's order. */
export type CatalystOtherNomination = Pick<CatalystNomination, "catalystId" | "podcast" | "nominee" | "nominationPath" | "voteCount">;

export type XPostFetchFailure = "invalid_url" | "not_found" | "unavailable";

export interface XPostAuthor {
  /** Canonical `@lowercase`. */
  handle: string;
  name: string;
  avatarUrl: string | null;
  xUserId: string;
}

export interface XPost {
  id: string;
  /** Canonical `https://x.com/<handle>/status/<id>`. */
  url: string;
  text: string;
  postedAt: string | null;
  author: XPostAuthor;
}

export interface ClaimedNomination {
  catalystId: string;
  podcastId: string;
  nomineeProfileId: string;
  refCode: string;
  /** False when this nomination was already claimed before this call. */
  newlyClaimed: boolean;
}

export interface ClaimResult {
  handle: string;
  /** The catalyst page, `/c/<handle>`. */
  pagePath: string;
  nominations: ClaimedNomination[];
}

/** A claim and the votes it cast (`claimCatalyst`): one public vote per nomination it newly claimed. */
export interface ClaimOutcome extends ClaimResult {
  /** The champion's own profile (the votes' signer). */
  claimerId: string;
  votes: Array<{ target: ChampionVoteTarget; vote: RecordedVote }>;
}

/** The claim action's answer to the browser. */
export interface ClaimAnswer {
  handle: string;
  pagePath: string;
  /** Nominations this claim made theirs (false: championed before). */
  newlyClaimed: number;
  /** Nominations that now hold their vote (cast by this claim, or already theirs). */
  votesCounted: number;
}

export interface ChampionVoter {
  profileId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
}

/** One nomination the champion's vote goes on, named as the vote and its side effects name it. */
export interface ChampionVoteTarget {
  catalystId: string;
  podcast: { id: string; name: string; slug: string };
  nominee: { id: string; slug: string; x_handle: string | null; first_name: string | null; last_name: string | null };
}

export interface ChampionVote {
  voter: ChampionVoter;
  targets: ChampionVoteTarget[];
}

export interface InviteResult {
  catalystId: string;
  /** A catalyst row was inserted (the person was not on this nomination's list at all). */
  created: boolean;
  /**
   * They had no invite on this nomination before: a new row, or a researched one invited now.
   * False when they were already invited (the link and draft are the same as before).
   */
  newInvite: boolean;
  person: CatalystPerson;
  /** The profile this invite made (index it for search, the caller's effect), else null. */
  madePerson: ProfileRow | null;
  refCode: string;
  /** `/c/<handle>?claim`, what the reply links to. */
  invitePath: string;
  inviteUrl: string;
  replyDraft: string;
}

export interface AdminCatalystRow {
  catalystId: string;
  person: CatalystPerson;
  post: CatalystPost | null;
  invitedAt: string | null;
  claimedAt: string | null;
  claimSource: "x" | "admin" | null;
  champion: boolean;
  refCode: string | null;
  broughtCount: number;
  pagePath: string | null;
  invitePath: string | null;
}

export const SOCIAL_PLATFORMS = ["x", "linkedin", "instagram", "youtube", "threads", "facebook", "tiktok", "github", "discord", "website", "other"] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export interface SocialLink {
  platform: SocialPlatform;
  url: string;
}

/** The catalyst's own profile, for pills and hover cards. */
export interface CatalystProfileSummary {
  id: string;
  slug: string | null;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  image_url: string | null;
  bio: string | null;
  x_follower_count: number | null;
}

/** One row of a nomination's catalyst list (Key Catalysts, "Championed by", the share step's tags). */
export interface NominationCatalyst {
  id: string;
  podcast_id: string;
  /** Legacy column: the NOMINEE's handle. Not the catalyst's identity. */
  x_handle: string;
  name: string;
  image_url: string | null;
  social_url: string | null;
  social_links: SocialLink[];
  descriptor: string | null;
  comment: string | null;
  supported: boolean;
  support_proof_url: string | null;
  rally_count: number;
  display_order: number;
  created_at: string;
  /** Set when the person claimed it (Sign in with X) or ops marked it. */
  claimed_at?: string | null;
  /** The catalyst page for an invited or championing catalyst, else null. */
  catalyst_path?: string | null;
  /** The linked profile's id (`catalyst_profile_id`), or null for older research rows. */
  catalyst_profile_id?: string | null;
  /** The linked profile; a catalyst is taggable when it has an X account. */
  profile?: CatalystProfileSummary | null;
}

/** A page of a nomination's catalysts, plus the list's total for "Show more". */
export interface CatalystsPage {
  catalysts: NominationCatalyst[];
  total: number;
}
