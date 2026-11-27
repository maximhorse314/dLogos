import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

// Registry of every reason something opens the nominate flow as a modal.
// Moved here (was components/engage/intents.ts) when the legacy engage flow
// — EngageProvider, EngageModal, its step registry and its localStorage
// persistence — was retired. Only the intent vocabulary survived: it is
// still the shared config shape every `useNominateFlow` caller and
// `NominateModal` itself key off.
export const ENGAGE_INTENTS = {
  QUICK_VOTE: "quick-vote",
  SHARE_NOMINATION: "share-nomination",
  START_CAMPAIGN: "start-campaign",
  SUGGEST_GUEST: "suggest-guest",
  ADD_VOICE: "add-voice",
  PLEDGE: "pledge",
  BOOST: "boost",
} as const;

export type EngageIntent = (typeof ENGAGE_INTENTS)[keyof typeof ENGAGE_INTENTS];

/**
 * Caller-supplied configuration for opening the nominate flow as a modal.
 *
 * This used to be interpreted by EngageProvider to choose between the legacy
 * EngageModal and the nominate flow, and to decide a localStorage persist
 * key. Both of those are gone: the nominate flow is the only destination
 * now, nothing is persisted, and `NominateModal` itself derives the flow's
 * entry point from `intent` (see its `resolvedEntry`) unless a caller passes
 * an explicit `entry` alongside this config.
 *
 * The step-shape fields (`stepIds`, `stepProps`, `stepLabels`, `singleStep`,
 * `hideReset`) described the legacy modal's per-caller step machine, which no
 * longer exists — `NominateModal` does not read them. They are kept on the
 * type only so any code still constructing one (tests, half-migrated
 * prototypes) keeps compiling; a caller of `useNominateFlow` should prefer
 * the explicit `entry` argument instead of trying to shape a config this way.
 */
export interface EngageOpenConfig {
  intent: EngageIntent;
  context?: string;
  startStep?: string;
  singleStep?: boolean;
  stepIds?: string[];
  initialSpeaker?: UserIdentity | null;
  initialPodcast?: Podcast | null;
  /**
   * The opener's nomination invite code (signature.invite_code). Threaded
   * into the rally step's share links as ?ref= and required for the
   * booster's BOOSTED share card, which is keyed by this code — without it
   * the card is suppressed even when the user has boosted.
   */
  inviteCode?: string;
  stepProps?: Record<string, unknown>;
  stepLabels?: Record<string, string>;
  hideReset?: boolean;
  // Fires once the flow's vote commits, for a caller whose seeded show was
  // the one actually voted for — e.g. V3PodcastPage pins the just-voted
  // nominee to the top of the leaderboard. Read directly by NominateModal.
  onAutoVoteSuccess?: (speaker: UserIdentity, podcast: Podcast) => void;
  requireAuth?: boolean;
  deferAuthUntilSubmit?: boolean;
}
