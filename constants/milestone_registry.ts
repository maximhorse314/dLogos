// constants/milestone_registry.ts
//
// THE milestone registry (spec §6.1): every rule that can post to @dlogosxyz,
// defined once. Rule keys never appear inline anywhere else. Zero imports so
// ops-runner can import it through src/shared.ts (phase 3).

/**
 * How long a `milestone_posts` row may sit in `posting` before the process that
 * wrote it is assumed gone.
 *
 * Shared on purpose: the worker's reap (`services/milestones/reconcile.ts`) and
 * the hub's manual resolve (`/api/v2/admin/hub/posts/[id]/mark-posted`) have to
 * agree on when a row is stranded, or an admin can be refused a row the sweep is
 * already treating as abandoned.
 */
export const STALE_POSTING_MS = 10 * 60 * 1000;

export type MilestoneEntityKind = "podcast" | "speaker" | "nomination";

export type MilestoneRuleKey =
  | "nomination.votes"
  | "nomination.comment_featured"
  | "nomination.top_question"
  | "nomination.catalyst_joined"
  | "nomination.pledge_total"
  | "speaker.votes"
  | "speaker.momentum"
  | "speaker.new_show"
  | "podcast.votes"
  | "podcast.momentum"
  | "podcast.leaderboard"
  | "podcast.new_nomination"
  | "podcast.nominations";

export type MilestoneMetric =
  | "signatures_total"
  | "signatures_7d"
  | "comment_featured"
  | "question_upvotes"
  | "catalyst_added"
  | "pledge_total_cents"
  | "shows_count"
  | "nominations_count"
  | "leaderboard_top3"
  | "first_votes";

export type MilestoneTrigger =
  | { kind: "ladder"; defaults: readonly number[] }
  | { kind: "event" }
  | { kind: "cadence"; every: "week" | "day" };

export interface MilestoneRule {
  key: MilestoneRuleKey;
  entity: MilestoneEntityKind;
  label: string;
  description: string;
  metric: MilestoneMetric;
  trigger: MilestoneTrigger;
  /** Template variables this rule hydrates (token names without braces). */
  variables: readonly string[];
  /** Default share-card family attached to a post for this rule. */
  cardFamily: string;
  enabledByDefault: boolean;
}

const VOTE_LADDER = [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000] as const;

export const MILESTONE_RULES: readonly MilestoneRule[] = [
  {
    key: "nomination.votes",
    entity: "nomination",
    label: "Votes",
    description: "Signatures on this nomination cross a ladder value.",
    metric: "signatures_total",
    trigger: { kind: "ladder", defaults: VOTE_LADDER },
    // guest_handle already degrades to the guest's NAME when they have no X handle
    // (see hydrateMilestoneVariables), so declaring guest_name as well would be a
    // variable no template can use without printing the same person twice.
    variables: ["guest_handle", "vote_count", "podcast_name", "link"],
    cardFamily: "milestone",
    enabledByDefault: true,
  },
  {
    key: "nomination.comment_featured",
    entity: "nomination",
    label: "Featured comment",
    description: "An admin stars a comment on this nomination.",
    metric: "comment_featured",
    trigger: { kind: "event" },
    variables: ["guest_name", "podcast_name", "link"],
    cardFamily: "quote",
    enabledByDefault: true,
  },
  {
    key: "nomination.top_question",
    entity: "nomination",
    label: "Top question",
    description: "A question for this guest crosses an upvote ladder value.",
    metric: "question_upvotes",
    trigger: { kind: "ladder", defaults: [10, 25, 50] },
    variables: ["guest_name", "podcast_name", "vote_count", "link"],
    cardFamily: "top-question",
    enabledByDefault: true,
  },
  {
    key: "nomination.catalyst_joined",
    entity: "nomination",
    label: "Catalyst joined",
    description: "A catalyst is added to this nomination.",
    metric: "catalyst_added",
    trigger: { kind: "event" },
    variables: ["guest_name", "podcast_name", "link"],
    cardFamily: "catalyst",
    enabledByDefault: true,
  },
  {
    key: "nomination.pledge_total",
    entity: "nomination",
    label: "Pledged total",
    description: "Pledged total crosses a dollar ladder value. Off until pledging is live.",
    metric: "pledge_total_cents",
    trigger: { kind: "ladder", defaults: [100000, 1000000, 5000000, 10000000] },
    // The metric is cents pledged, so the money is the figure the post carries.
    // vote_count would have printed the raw cent count as a vote tally.
    variables: ["guest_name", "podcast_name", "pledged_total", "link"],
    cardFamily: "milestone",
    enabledByDefault: false,
  },
  {
    key: "speaker.votes",
    entity: "speaker",
    label: "Votes across shows",
    description: "Votes for this speaker across every show cross a ladder value.",
    metric: "signatures_total",
    trigger: { kind: "ladder", defaults: VOTE_LADDER },
    // speaker_handle degrades to the speaker's name when there is no X handle,
    // so speaker_name alongside it is a variable the template cannot spend.
    variables: ["speaker_handle", "vote_count", "link"],
    cardFamily: "milestone",
    enabledByDefault: true,
  },
  {
    key: "speaker.momentum",
    entity: "speaker",
    label: "Momentum",
    // A rolling window RE-FIRES: while the level holds, each week is a fresh
    // fact. Unlabelled, a run of these reads as the same post going out twice.
    description: "Votes for this speaker in the last 7 days cross a ladder value. It fires again each week the level holds.",
    metric: "signatures_7d",
    trigger: { kind: "ladder", defaults: [25, 50, 100] },
    variables: ["speaker_handle", "vote_count", "link"],
    cardFamily: "momentum",
    enabledByDefault: true,
  },
  {
    key: "speaker.new_show",
    entity: "speaker",
    label: "Wanted on another show",
    description: "This speaker is nominated on a new show; the shows count crosses a ladder value.",
    metric: "shows_count",
    trigger: { kind: "ladder", defaults: [2, 3, 5] },
    variables: ["speaker_handle", "shows_count", "link"],
    cardFamily: "which-podcast",
    enabledByDefault: true,
  },
  {
    key: "podcast.votes",
    entity: "podcast",
    label: "Votes across nominations",
    description: "Votes across every nomination on this show cross a ladder value.",
    metric: "signatures_total",
    trigger: { kind: "ladder", defaults: VOTE_LADDER },
    variables: ["podcast_name", "vote_count", "link"],
    cardFamily: "milestone",
    enabledByDefault: true,
  },
  {
    key: "podcast.momentum",
    entity: "podcast",
    label: "Momentum",
    description: "Votes on this show in the last 7 days cross a ladder value. It fires again each week the level holds.",
    metric: "signatures_7d",
    trigger: { kind: "ladder", defaults: [25, 50, 100] },
    variables: ["podcast_name", "vote_count", "link"],
    cardFamily: "momentum",
    enabledByDefault: true,
  },
  {
    key: "podcast.leaderboard",
    entity: "podcast",
    label: "Top 3 guests",
    description: "Weekly, and whenever the top 3 requested guests change.",
    metric: "leaderboard_top3",
    trigger: { kind: "cadence", every: "week" },
    variables: ["podcast_name", "top3", "link"],
    cardFamily: "leaderboard",
    enabledByDefault: true,
  },
  {
    key: "podcast.new_nomination",
    entity: "podcast",
    label: "New nomination",
    description: "A new guest on this show reaches their first 5 votes.",
    metric: "first_votes",
    trigger: { kind: "ladder", defaults: [5] },
    variables: ["podcast_name", "guest_name", "vote_count", "link"],
    cardFamily: "launch",
    enabledByDefault: true,
  },
  {
    key: "podcast.nominations",
    entity: "podcast",
    label: "Guests nominated",
    description: "The number of guests nominated on this show crosses a ladder value.",
    metric: "nominations_count",
    trigger: { kind: "ladder", defaults: [5, 10, 25, 50] },
    variables: ["podcast_name", "nominations_count", "link"],
    cardFamily: "which-speaker",
    enabledByDefault: true,
  },
];

export const DEFAULT_MILESTONE_TEMPLATES: Record<MilestoneRuleKey, string> = {
  "nomination.votes": "{{vote_count}} fans want {{guest_handle}} on {{podcast_name}}. Add your vote: {{link}}",
  "nomination.comment_featured": "A fan on why {{guest_name}} belongs on {{podcast_name}}. Read it and add your vote: {{link}}",
  "nomination.top_question": "The top question fans want {{guest_name}} to answer on {{podcast_name}} has {{vote_count}} upvotes. Add yours: {{link}}",
  "nomination.catalyst_joined": "A catalyst has joined the call for {{guest_name}} on {{podcast_name}}. Add your vote: {{link}}",
  "nomination.pledge_total": "Fans have pledged {{pledged_total}} for {{guest_name}} on {{podcast_name}}. Add your vote: {{link}}",
  "speaker.votes": "{{vote_count}} votes across shows for {{speaker_handle}}. See where fans want them: {{link}}",
  "speaker.momentum": "{{vote_count}} votes this week for {{speaker_handle}}. See where fans want them: {{link}}",
  "speaker.new_show": "Fans now want {{speaker_handle}} on {{shows_count}} shows. See them: {{link}}",
  "podcast.votes": "{{vote_count}} votes for guests fans want on {{podcast_name}}. See the board: {{link}}",
  "podcast.momentum": "{{vote_count}} votes this week for guests on {{podcast_name}}. See the board: {{link}}",
  "podcast.leaderboard": "This week's most requested guests for {{podcast_name}}: {{top3}}. Add your vote: {{link}}",
  "podcast.new_nomination": "{{guest_name}} is now nominated for {{podcast_name}} with {{vote_count}} votes. Add yours: {{link}}",
  "podcast.nominations": "{{nominations_count}} guests are now nominated for {{podcast_name}}. See who: {{link}}",
};

export function rulesFor(kind: MilestoneEntityKind): MilestoneRule[] {
  return MILESTONE_RULES.filter((r) => r.entity === kind);
}

/** First ladder value strictly above `current`, or null when the ladder is exhausted. */
export function nextThreshold(ladder: readonly number[], current: number): number | null {
  for (const v of ladder) if (v > current) return v;
  return null;
}

export interface MilestoneEntityInput {
  entityName: string;
  podcastName?: string;
  speakerName?: string;
  speakerHandle?: string | null;
  href: string;
  /** The metric value the rule fired at (vote count, shows count, ...). */
  value: number;
  /** Rule-specific strings the caller resolves (top3, showsCount, nominationsCount). */
  extras?: Record<string, string>;
}

export interface HydrateOptions {
  /**
   * Allow a declared variable to resolve to an empty string. The hub's preview
   * passes this, because an admin opens the hub before every input exists and a
   * half-filled preview is still worth reading. The poster job must NOT pass it:
   * a post that silently drops a figure is worse than a post that never goes.
   */
  allowEmpty?: boolean;
}

/** Cents to a plain en-US dollar figure. Whole dollars carry no cents. */
function formatDollars(cents: number): string {
  const dollars = cents / 100;
  const whole = Number.isInteger(dollars);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(dollars);
}

/**
 * The ONE place template variables come from. The hub preview and the poster
 * job both call this, so what an admin previews is what posts (spec §6.1).
 *
 * Throws when a declared variable resolves to nothing, unless the caller opts
 * out with `allowEmpty`. Before this, a missing `top3` (or any other extra)
 * produced a post with a hole in it and nothing anywhere said so.
 */
export function hydrateMilestoneVariables(
  ruleKey: MilestoneRuleKey,
  input: MilestoneEntityInput,
  opts?: HydrateOptions,
): Record<string, string> {
  const rule = MILESTONE_RULES.find((r) => r.key === ruleKey);
  if (!rule) throw new Error(`Unknown milestone rule: ${ruleKey}`);
  const handle = input.speakerHandle
    ? `@${input.speakerHandle.replace(/^@/, "")}`
    : input.speakerName ?? input.entityName;
  const all: Record<string, string> = {
    guest_handle: handle,
    guest_name: input.speakerName ?? input.entityName,
    speaker_name: input.speakerName ?? input.entityName,
    speaker_handle: handle,
    podcast_name: input.podcastName ?? input.entityName,
    vote_count: String(input.value),
    pledged_total: formatDollars(input.value),
    shows_count: input.extras?.showsCount ?? String(input.value),
    nominations_count: input.extras?.nominationsCount ?? String(input.value),
    top3: input.extras?.top3 ?? "",
    link: input.href,
  };
  const out: Record<string, string> = {};
  for (const v of rule.variables) {
    const value = all[v] ?? "";
    if (!value && !opts?.allowEmpty) throw new Error(`Milestone variable ${v} is empty for ${ruleKey}`);
    out[v] = value;
  }
  return out;
}

export function resolveMilestoneTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? "");
}

export type TemplateTokenCheck = { ok: true } | { ok: false; unknown: string[] };

/**
 * Does every `{{token}}` in this template name something the rule actually
 * hydrates?
 *
 * The pair to hydrateMilestoneVariables, and it exists because the two failure
 * modes are asymmetric. hydrate returns ONLY the rule's own variables, and
 * resolveMilestoneTemplate replaces an unknown token with the empty string — so a
 * template naming `{{shows_count}}` on a votes rule does not throw, it posts a
 * sentence with a hole in it. Nothing downstream can tell that from a deliberate
 * blank, which is why the check belongs at the moment an admin SAVES the text.
 *
 * Reports every unknown token rather than the first, deduped and in written
 * order, so one save answers the whole edit instead of one typo at a time.
 *
 * A SPACED BRACE IS A TYPO TOO. `resolveMilestoneTemplate` substitutes on
 * `{{name}}` with no padding, so `{{ vote_count }}` is left in the post
 * VERBATIM, braces and all — the one failure that is visible to a reader and
 * invisible to a name check. It is reported under its trimmed name so the
 * message reads the way the author wrote it.
 */
export function validateTemplateTokens(ruleKey: MilestoneRuleKey, template: string): TemplateTokenCheck {
  const rule = MILESTONE_RULES.find((r) => r.key === ruleKey);
  if (!rule) throw new Error(`Unknown milestone rule: ${ruleKey}`);
  const known = new Set<string>(rule.variables);
  const unknown: string[] = [];
  // Deliberately WIDER than the pattern resolveMilestoneTemplate substitutes on:
  // this also matches the padded braces resolve leaves alone, which is the whole
  // point of checking. A padded token is reported even when its NAME is known.
  const pattern = /\{\{(\s*)(\w+)(\s*)\}\}/g;
  let match = pattern.exec(template);
  while (match) {
    const token = match[2];
    const padded = Boolean(match[1] || match[3]);
    if ((padded || !known.has(token)) && unknown.indexOf(token) === -1) unknown.push(token);
    match = pattern.exec(template);
  }
  return unknown.length ? { ok: false, unknown } : { ok: true };
}
