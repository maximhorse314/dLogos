import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import type { NominationPledging } from "@/lib/pledging/pledgeSwitch";

/** The shapes the Admin Hub's services return; the hub's components re-export them (components/admin/hub/types.ts). */

export interface HubSeedingSection { id: string; label: string; seeded: boolean }
export interface HubSeedingStatus { sections: HubSeedingSection[]; lastSeededAt: string | null }

export interface HubNote { id: string; body: string; authorEmail: string; createdAt: string }

// ── Overview ────────────────────────────────────────────────────────────────
export interface HubStat { id: string; label: string; value: number | string | null; hint?: string }
/** null = auto (node_type / follower-count decides). See lib/profile/viewOverride.ts. */
export type HubProfileView = "speaker" | "fan" | null;
export interface HubOverview {
  stats: HubStat[];
  nextMilestone: { ruleKey: MilestoneRuleKey; label: string; at: number; current: number } | null;
  lastPost: { ruleKey: MilestoneRuleKey | null; label: string; postedAt: string; status: HubPostStatus } | null;
  /**
   * Which view renders at this profile's URL, and whether an admin has forced
   * it. `undefined` for podcast/nomination entities — there is no fan/speaker
   * duality to override on those kinds, so the field is absent rather than
   * `null` (which would read as "a speaker page with no override").
   */
  profileView?: HubProfileView;
  /**
   * A podcast's own pledging switch, `podcasts.page_config.pledge_enabled`: on for
   * every nomination on the show. `null` when the read failed (unknown, never "off");
   * absent for speaker and nomination entities.
   */
  pledgeEnabled?: boolean | null;
  /**
   * True when the show never set its own switch, so `pledgeEnabled` is the global
   * default (`pledge_enabled_by_default`). Null when the read failed; absent with
   * `pledgeEnabled`.
   */
  pledgeEnabledIsDefault?: boolean | null;
  /**
   * A nomination's pledging: the show's switch, its own override
   * (`podcast_nomination_metadata.pledge_enabled`, null = use the show) and what fans get
   * (lib/pledging/pledgeSwitch.ts). `null` when a read failed (unknown, never "off");
   * absent for podcast and speaker entities.
   */
  nominationPledging?: NominationPledging | null;
}

// ── Share cards ─────────────────────────────────────────────────────────────
export interface HubUploadSlot { slot: number; imageUrl: string | null; carouselPosition: number | null }

// ── Milestones (services/milestones) ────────────────────────────────────────
/**
 * `posting` is the row's FIRST state, not an edge case: the worker writes the row
 * before it calls X, so any poll taken while a send is in flight returns one.
 * Leaving it out rendered a blank chip for exactly the window an admin is
 * watching. `mock` is the mock source's own; the DB never holds it.
 */
export type HubPostStatus = "posting" | "sent" | "failed" | "ambiguous" | "test_mode" | "mock";
export interface HubMilestoneRuleState {
  ruleKey: MilestoneRuleKey;
  label: string;
  description: string;
  ladder: number[] | null;
  current: number | null;
  firedAt: number | null;
  firedOn: string | null;
  nextAt: number | null;
  /**
   * The poster's own reason for closing the event behind `firedAt` — an
   * unresolved earlier attempt, a superseded rung, a muted rule. A rung is
   * recorded whether or not a post went out, so without this a row reads
   * "Fired at 300" for a milestone nobody can prove was ever posted. Null when
   * the event carried no note, which is the ordinary case.
   */
  firedNote: string | null;
  /**
   * ONE flag over TWO causes: this page's own mute, and the rule being off for
   * every page (the route reports a globally disabled rule as muted here,
   * because showing it as live would promise a post the poster refuses). The
   * view cannot tell them apart, so the section says so at the switch.
   */
  muted: boolean;
  template: string;
  override: string | null;
  variables: Record<string, string>;
}
export interface HubPost {
  id: string;
  ruleKey: MilestoneRuleKey | null;
  /**
   * The rule's registry label. A podcast page's history is show-WIDE (it carries
   * the pair-typed rows too), so a row needs to say which rule it came from or a
   * reader cannot tell a show milestone from a guest's.
   */
  ruleLabel?: string | null;
  content: string;
  /** The card that went out with the post; null when the post was text only. */
  cardUrl: string | null;
  postedAt: string;
  status: HubPostStatus;
  tweetUrl: string | null;
  isTest: boolean;
  source: "auto" | "manual";
  postedBy: string | null;
}
export interface HubMilestoneView {
  config: { enabled: boolean; testMode: boolean };
  rules: HubMilestoneRuleState[];
  history: HubPost[];
}

// ── Short links (services/shareLinks) ───────────────────────────────────────
/**
 * One short link: `dlogos.xyz/d/<alias>` → this page. The destination is NOT
 * stored anywhere, here or in the DB — it is derived from the entity's current
 * slugs on every request, which is what lets an alias survive a rename.
 */
export interface HubLink {
  id: string;
  alias: string;
  disabled: boolean;
  createdAt: string;
  /** "auto": the nomination's automatic link; "admin": made in this panel. */
  source: "admin" | "auto";
  /** The link shares and share cards use (view `share_link_aliases`). */
  shared: boolean;
}
/**
 * The answer to "can I have this one?". `reason` says WHICH kind of no, because
 * "already taken" and "not a valid link" ask the admin for different things.
 */
export interface HubAliasCheck { alias: string; available: boolean; reason: "taken" | "format" | null }
