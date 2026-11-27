import { z } from "zod";
import { MILESTONE_RULES, type MilestoneRuleKey } from "@/constants/milestone_registry";

/**
 * Request shapes for the admin hub's own endpoints. APP-ONLY (not a shared
 * contract file) — it is never reached from `ops-runner`, so it may grow beyond
 * zod later if it needs to; today it does not.
 *
 * The one non-obvious piece is `HubEntityRefSchema`. The hub addresses three page
 * kinds through ONE endpoint each, and each kind needs a DIFFERENT pair of refs.
 * Expressing that as two optional uuids and hoping the caller gets it right is
 * how a nomination override ends up written onto a podcast row, so the refs are
 * checked AGAINST the kind rather than merely being present.
 */
export const HubKindSchema = z.enum(["podcast", "speaker", "nomination"]);
export type HubKind = z.infer<typeof HubKindSchema>;

export const HubEntityRefSchema = z
  .object({
    kind: HubKindSchema,
    podcastId: z.string().uuid().optional(),
    profileId: z.string().uuid().optional(),
  })
  .superRefine((v, ctx) => {
    // Each kind names EXACTLY the refs it addresses — an extra ref is rejected as
    // firmly as a missing one, because a podcast save carrying a profileId is a
    // caller that thinks it is saving something else.
    const ok =
      (v.kind === "podcast" && !!v.podcastId && !v.profileId) ||
      (v.kind === "speaker" && !!v.profileId && !v.podcastId) ||
      (v.kind === "nomination" && !!v.podcastId && !!v.profileId);
    if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "refs do not match kind" });
  });
export type HubEntityRef = z.infer<typeof HubEntityRefSchema>;

export const HubNoteBodySchema = z.object({ body: z.string().trim().min(1).max(4000) });
export type HubNoteBodyInput = z.infer<typeof HubNoteBodySchema>;

export const HubCarouselSchema = z.object({ slots: z.array(z.number().int().min(1).max(9)).max(9) });
export type HubCarouselInput = z.infer<typeof HubCarouselSchema>;

// ── Milestones (phase 3b) ───────────────────────────────────────────────────

/**
 * Rule keys are validated against the REGISTRY, not against a copy: `rule_key`
 * is a FK on every milestone table, so a typo that reached the DB would 500 on
 * insert rather than answer the admin.
 */
export const HubMilestoneRuleKeySchema = z.enum(
  MILESTONE_RULES.map((r) => r.key) as [MilestoneRuleKey, ...MilestoneRuleKey[]],
);

/**
 * A PATCH, not a replacement: an absent key keeps whatever is stored. The hub's
 * mute toggle and its text editor are two separate controls on one row, and
 * either one sending the other's field as `undefined` would silently reset it.
 *
 * `override: null` (or blank) CLEARS the text — that is how the editor expresses
 * "go back to the default template", and `undefined` cannot express it.
 *
 * The 2000-character cap is `milestone_templates`' own CHECK. It is NOT 280: a
 * template is unrendered, so its length says little about the post's. The
 * poster enforces the real limit on the rendered text and fails loudly there.
 */
export const HubMilestoneOverrideSchema = HubEntityRefSchema.and(
  z.object({
    ruleKey: HubMilestoneRuleKeySchema,
    override: z.string().max(2000).nullish(),
    muted: z.boolean().optional(),
  }),
).superRefine((v, ctx) => {
  // The override is keyed by the RULE's entity type, not the event's — see
  // ops-runner's `overrideRefFor`, which builds the ref from `rule.entity_type`.
  // So a podcast page saving `podcast.new_nomination` is correct even though the
  // rule's EVENTS are written pair-typed, and the check is simply
  // rule.entity === kind. Without it a nomination page could write a row for a
  // speaker rule that the poster would then never look for: a mute that silently
  // does nothing.
  const rule = MILESTONE_RULES.find((r) => r.key === v.ruleKey);
  if (rule && rule.entity !== v.kind) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ruleKey"], message: "rule does not belong to this kind" });
  }
});
export type HubMilestoneOverrideInput = z.infer<typeof HubMilestoneOverrideSchema>;

/** One hand-written post from the composer. `ruleKey` is optional context, not a trigger. */
export const HubPostSchema = HubEntityRefSchema.and(
  z.object({
    ruleKey: HubMilestoneRuleKeySchema.nullish(),
    text: z.string().trim().min(1).max(280),
    cardUrl: z.string().url().nullish(),
    test: z.boolean(),
  }),
);
export type HubPostInputBody = z.infer<typeof HubPostSchema>;

export const HubMarkPostedSchema = z.object({ tweetUrl: z.string().trim().min(1).max(500) });
export type HubMarkPostedInput = z.infer<typeof HubMarkPostedSchema>;

// ---------------------------------------------------------------------------
// GLOBAL milestone settings (/admin → Tweets → Podcasts). These are not
// per-entity like the hub schemas above: one row of config and one row per
// registry rule, governing every page at once.
// ---------------------------------------------------------------------------

/**
 * The two master switches, as a PATCH — an absent key keeps what is stored. The
 * tab saves one switch at a time, and a body that omitted the other would
 * otherwise reset it.
 *
 * `xPostingEnabled` is the one with consequences: turning it on releases nothing
 * by itself, because the route flips it through `flip_x_posting`, which
 * baselines the pending backlog in the same transaction.
 *
 * `milestone_tweet_config.enabled` IS DELIBERATELY ABSENT. Nothing reads that
 * column any more — the detectors, the dispatcher and the poster all gate on
 * `x_posting_enabled` + `test_mode`, and its one historical reader lost its
 * trigger in Task 2. Accepting it here would let an admin move a switch
 * captioned "nothing new is queued at all" that queues everything regardless,
 * which is the g133/g144 family: a control that exists in the code and governs
 * nothing. The column stays for history; see docs/tech-debt.md.
 */
export const AdminMilestoneConfigSchema = z
  .object({
    testMode: z.boolean().optional(),
    xPostingEnabled: z.boolean().optional(),
  })
  .refine((v) => v.testMode !== undefined || v.xPostingEnabled !== undefined, {
    message: "no switch supplied",
  });
export type AdminMilestoneConfigInput = z.infer<typeof AdminMilestoneConfigSchema>;

/** A ladder is capped at 20 rungs. Past that it is a list nobody reads, and every rung is a post. */
export const MILESTONE_LADDER_MAX_RUNGS = 20;

/**
 * One rule's admin-editable half: whether it fires at all, and where.
 *
 * THE LADDER IS NORMALISED HERE, not just checked: sorted ascending and
 * deduped, so what the DB holds cannot depend on the order an admin typed. The
 * client sorts too — this is the authority, not a second opinion.
 *
 * `null` clears the ladder. It is only meaningful for a rule that HAS one; an
 * event or cadence rule with a ladder would advertise rungs its detector never
 * looks at, so setting one is refused rather than ignored.
 */
export const AdminMilestoneRuleSchema = z
  .object({
    ruleKey: HubMilestoneRuleKeySchema,
    enabled: z.boolean().optional(),
    ladder: z
      .array(z.number().int().positive())
      .max(MILESTONE_LADDER_MAX_RUNGS)
      .nullable()
      .optional()
      .transform((v) => (v ? Array.from(new Set(v)).sort((a, b) => a - b) : v)),
  })
  .superRefine((v, ctx) => {
    const rule = MILESTONE_RULES.find((r) => r.key === v.ruleKey);
    if (!rule || v.ladder === undefined) return;
    const isLadderRule = rule.trigger.kind === "ladder";

    if (!isLadderRule && v.ladder !== null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ladder"], message: "rule has no ladder" });
      return;
    }
    if (isLadderRule && (v.ladder === null || v.ladder.length === 0)) {
      // An empty ladder is not "off", it is a rule that silently never fires
      // again while still reading as enabled. Turning it off is the switch.
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ladder"], message: "ladder cannot be empty" });
      return;
    }
    // podcast.new_nomination means "a NEW guest reached their first N votes".
    // Give it a second rung and the same guest announces themselves as new
    // twice, which is the one thing the rule exists to say once.
    if (v.ruleKey === "podcast.new_nomination" && v.ladder && v.ladder.length !== 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ladder"], message: "single rung only" });
    }
  });
export type AdminMilestoneRuleInput = z.infer<typeof AdminMilestoneRuleSchema>;

/**
 * A rule's DEFAULT post text. The 2000-character cap is `milestone_templates`'
 * own CHECK, not 280: a template is unrendered, so its length says little about
 * the post's, and the poster enforces the real limit on the rendered text.
 *
 * Token validity is checked in the route against the registry, because
 * `resolveMilestoneTemplate` replaces an unknown token with the empty string
 * rather than throwing — a typo posts a sentence with a hole in it.
 */
export const AdminMilestoneTemplateSchema = z.object({
  ruleKey: HubMilestoneRuleKeySchema,
  template: z.string().trim().min(1).max(2000),
});
export type AdminMilestoneTemplateInput = z.infer<typeof AdminMilestoneTemplateSchema>;

// ── URL aliases (task 5) ────────────────────────────────────────────────────

export const HUB_ALIAS_MIN_LENGTH = 3;
export const HUB_ALIAS_MAX_LENGTH = 60;
/** The same shape `url_aliases.alias` CHECKs. Exported so the panel can pre-check as you type. */
export const HUB_ALIAS_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * An alias is LOWERCASED HERE, not merely rejected when it arrives uppercase.
 *
 * The lookup at `/d/<alias>` lowercases the incoming segment, so a row stored as
 * `JRE` would be unreachable — a link that resolves for nobody. Normalising at
 * the schema means the collision check and the insert see the identical string,
 * which is what makes "that one is taken" true rather than approximately true.
 */
export const HubAliasSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(HUB_ALIAS_MIN_LENGTH)
  .max(HUB_ALIAS_MAX_LENGTH)
  .regex(HUB_ALIAS_PATTERN);

/** POST /api/v2/admin/hub/links — one alias for one page. */
export const HubAliasCreateSchema = HubEntityRefSchema.and(z.object({ alias: HubAliasSchema }));
export type HubAliasCreateInput = z.infer<typeof HubAliasCreateSchema>;

/** PATCH /api/v2/admin/hub/links: turn one of this page's links off, or back on. */
export const HubAliasToggleSchema = HubEntityRefSchema.and(z.object({ alias: HubAliasSchema, disabled: z.boolean() }));
export type HubAliasToggleInput = z.infer<typeof HubAliasToggleSchema>;
