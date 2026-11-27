import type { MilestoneEntityKind, MilestoneRuleKey } from "@/constants/milestone_registry";

/**
 * Types for the GLOBAL milestone settings tab (/admin → Tweets → Podcasts) and
 * the three routes behind it.
 *
 * Shared rather than declared twice, the same way the hub shares
 * `components/admin/hub/types.ts` with `/api/v2/admin/hub/*`: the route and the
 * screen are one contract, and two copies of it drift.
 */

/**
 * The two master switches, as the settings tab sees them.
 *
 * `milestone_tweet_config.enabled` is NOT here. Nothing reads that column any
 * more, so a switch over it would be inert with a caption claiming otherwise.
 */
export interface AdminMilestoneConfig {
  /** Nothing reaches X while this is on; posts are recorded as `test_mode`. */
  testMode: boolean;
  /** The phase-3b master switch. Flipping it on baselines the pending backlog. */
  xPostingEnabled: boolean;
}

/** One rule as the tab renders it: the registry's half and the DB's half together. */
export interface AdminMilestoneRule {
  ruleKey: MilestoneRuleKey;
  entity: MilestoneEntityKind;
  label: string;
  /**
   * Straight from the registry, and the reason momentum rules read honestly:
   * their description says they fire again each week the level holds, so a run
   * of them is not mistaken for the same post going out twice.
   */
  description: string;
  trigger: "ladder" | "event" | "cadence";
  enabled: boolean;
  /** NULL for event and cadence rules. */
  ladder: number[] | null;
  cadence: string | null;
  /**
   * `podcast.new_nomination` means "a NEW guest reached their first N votes", so
   * a second rung would have the same guest announce themselves as new twice.
   */
  singleRung: boolean;
  /** The tokens this rule can spend, for the template editor's own guidance. */
  variables: string[];
}

/** A rule's default post text. */
export interface AdminMilestoneTemplate {
  ruleKey: MilestoneRuleKey;
  template: string;
  /** The registry default, so the editor can show what "reset" would restore. */
  registryDefault: string;
}

/**
 * The five statuses `milestone_posts` CHECKs, and only those.
 *
 * Deliberately NOT `HubPostStatus`, which carries an extra `mock` for the hub's
 * own demo source: this tab reads real rows, so a `mock` chip here would be a
 * state the DB cannot hold.
 */
export type AdminMilestonePostStatus = "posting" | "sent" | "failed" | "ambiguous" | "test_mode";

/** One row of the global post log — every entity, newest first. */
export interface AdminMilestonePost {
  id: string;
  ruleKey: MilestoneRuleKey | null;
  /** The log is cross-rule, so a row has to name its own rule. */
  ruleLabel: string | null;
  /** The page it went out about, resolved for reading. Empty when the row's refs no longer resolve. */
  entityName: string;
  entityKind: MilestoneEntityKind;
  content: string;
  status: AdminMilestonePostStatus;
  isTest: boolean;
  source: "auto" | "manual";
  tweetUrl: string | null;
  postedAt: string;
}
