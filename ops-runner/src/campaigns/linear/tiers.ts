import { GROWTH_LABEL_IDS, GROWTH_STATE_IDS, GROWTH_USER_IDS } from "./ids";

// Linear priority scale: 0 No priority, 1 Urgent, 2 High, 3 Medium, 4 Low.
const URGENT = 1;
const HIGH = 2;
const MEDIUM = 3;

export type CampaignTierKey = "lite" | "simple";

// Every campaign starts Lite (campaigns/linear/index.ts creates both milestones but
// only this tier's issues); "simple" is reached only via promotion (not built yet —
// campaigns/linear/index.ts's promotion entry point creates its issues then).
export const TIER_ORDER: CampaignTierKey[] = ["lite", "simple"];

export interface TierIssueTemplate {
  key: string;
  title: string;
  description: string;
  labelIds: string[];
  priority: number;
  assigneeId: string;
  /** Days after the tier's start date (L0 for lite, S0 for simple) this issue is due. */
  dueOffsetDays: number;
}

export type IssueRelationTemplateType = "blocks" | "related";

export interface IssueRelationTemplate {
  type: IssueRelationTemplateType;
  from: string;
  to: string;
}

export interface TierDefinition {
  key: CampaignTierKey;
  milestoneName: string;
  milestoneDescription: string;
  issues: TierIssueTemplate[];
  relations: IssueRelationTemplate[];
}

// Lite tier issue set — genericized (bracket-placeholder) from the two real reference
// projects built by Pruthvi: "LITE CAMPAIGN: Dario Amodei x Hard Fork" and "LITE
// CAMPAIGN: Andrew Wilson x Candace Owens" (fetched live 2026-08-10). Structure
// (Objective / Source of truth / Complete when) and due-date offsets (L0/L+1/L+3/L+5)
// match those projects exactly; the campaign-specific prose is replaced with the same
// [Bracket Token] placeholders substitutePlaceholders.ts already knows.
const LITE_ISSUES: TierIssueTemplate[] = [
  {
    key: "campaignIntakeSetup",
    title: "Campaign Intake, Nomination Seeding & Project Setup – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Complete the canonical campaign workspace from the Airtable nomination for \`[Guest Name] x [Host / Podcast Name]\` without creating a duplicate project.

## Source of truth

Airtable nomination: [Nomination Page URL]

## Complete when

- [ ] Airtable research and links are confirmed
- [ ] Guest, podcast and nomination surfaces are confirmed
- [ ] Both milestones and the Lite issue set exist
- [ ] Lite owners and dates are active
- [ ] Project-created summary is posted in #campaigns

**L0: [Campaign Launch Date].**`,
    labelIds: [GROWTH_LABEL_IDS.strategyOpsAndPlanning],
    priority: HIGH,
    assigneeId: GROWTH_USER_IDS.arnob,
    dueOffsetDays: 0,
  },
  {
    key: "campaignDirectionGuardrails",
    title: "Campaign Direction & Launch Guardrails – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Approve the Lite campaign premise, factual guardrails and success/stop conditions for \`[Guest Name] x [Host / Podcast Name]\`.

## Direction

Primary angle: [Primary Angle]
Why now: [Why Now Trigger]

## Complete when

- [ ] Core question and why-now premise are approved
- [ ] Claims and guardrails are locked
- [ ] Lite success and stop signals are confirmed

Brian approves. Pruthvi prepares direction. Escalate to Ankit only if required.`,
    labelIds: [GROWTH_LABEL_IDS.strategyOpsAndPlanning, GROWTH_LABEL_IDS.contentAndCopy],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.brian,
    dueOffsetDays: 0,
  },
  {
    key: "publicInvitationPost",
    title: "Public Invitation Post + Visual – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Produce and publish the main Lite invitation post and visual for \`[Guest Name] x [Host / Podcast Name]\`, centered on [Primary Angle].

## Source of truth

Live nomination: [Nomination Page URL]

## Complete when

- [ ] Final copy and factual framing are approved
- [ ] Visual is approved
- [ ] Nomination CTA and link are correct
- [ ] Post is published and the live link is added
- [ ] TJ and Sufyan receive the live asset for activation

Pruthvi owns copy and publishing. Dagim produces the visual. Brian approves.`,
    labelIds: [GROWTH_LABEL_IDS.designAndVisualAssets, GROWTH_LABEL_IDS.distributionAndOutreach, GROWTH_LABEL_IDS.contentAndCopy],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 1,
  },
  {
    key: "researchThread",
    title: "Research Thread + Visual – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Publish the source-backed Lite thread for \`[Guest Name] x [Host / Podcast Name]\`, explaining [Primary Angle] and why now: [Why Now Trigger].

## Complete when

- [ ] Current claims and sources are verified
- [ ] Approved catalyst inputs are incorporated
- [ ] Visual is approved
- [ ] Thread is published and the live link is added

Pruthvi owns the thread. Dagim produces the visual. Brian approves.`,
    labelIds: [GROWTH_LABEL_IDS.designAndVisualAssets, GROWTH_LABEL_IDS.distributionAndOutreach, GROWTH_LABEL_IDS.contentAndCopy],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 3,
  },
  {
    key: "catalystResearchOutreach",
    title: "Catalyst Research & Outreach – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Activate credible catalysts relevant to [Community / Niche] through questions, attributable responses, public replies and warm forwards for \`[Guest Name] x [Host / Podcast Name]\`.

## Complete when

- [ ] Priority accounts are reverified and tiered
- [ ] First-wave outreach is sent
- [ ] Responses, permissions and promised actions are tracked
- [ ] Strong questions and corrections are handed to Pruthvi
- [ ] Warm host/show-side bridges are escalated to Brian

TJ owns execution. Brian handles senior relationships.`,
    labelIds: [GROWTH_LABEL_IDS.strategyOpsAndPlanning, GROWTH_LABEL_IDS.distributionAndOutreach],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.tj,
    dueOffsetDays: 5,
  },
  {
    key: "communitySupporterOutreach",
    title: "Community & Supporter Outreach – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Turn relevant [Community / Niche] audiences into useful questions, votes and visible participation for \`[Guest Name] x [Host / Podcast Name]\`.

## Complete when

- [ ] Relevant communities and active reply surfaces are mapped
- [ ] Qualified people are contacted with question-led messages
- [ ] Useful questions, objections and corrections are captured
- [ ] Responders are re-engaged when the invitation and thread go live
- [ ] Votes, replies and shares are tracked

Sufyan owns outreach. Pruthvi coordinates campaign messaging.`,
    labelIds: [GROWTH_LABEL_IDS.strategyOpsAndPlanning, GROWTH_LABEL_IDS.distributionAndOutreach],
    priority: HIGH,
    assigneeId: GROWTH_USER_IDS.sufyan,
    dueOffsetDays: 5,
  },
  {
    key: "trackingAttributionSync",
    title: "Tracking, Attribution & Airtable–Linear Sync – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Connect the Airtable nomination, Linear project and Drive folder for \`[Guest Name] x [Host / Podcast Name]\` while preventing duplicate creation.

## Complete when

- [ ] Airtable record is stored as the idempotency key
- [ ] Linear project URL is written back to Airtable
- [ ] Nomination, post and outreach tracking links are confirmed
- [ ] Duplicate project creation is prevented
- [ ] Reporting ownership is confirmed

Arnob owns setup. Pruthvi supports campaign requirements.`,
    labelIds: [GROWTH_LABEL_IDS.strategyOpsAndPlanning, GROWTH_LABEL_IDS.distributionAndOutreach],
    priority: HIGH,
    assigneeId: GROWTH_USER_IDS.arnob,
    dueOffsetDays: 0,
  },
  {
    key: "liteTrackingPromotionDecision",
    title: "Lite Tracking, Momentum Review & Promotion Decision – [Guest Name] x [Host / Podcast Name]",
    description: `## Objective

Measure the Lite campaign for \`[Guest Name] x [Host / Podcast Name]\` and record a stop, extend or promote decision.

## Judging criteria (informational, not a hard gate — can change)

- Host/show team is onboard and ready to push
- At least 3 catalysts have explicitly agreed to push or publicly support
- The nomination page has verified votes

## Complete when

- [ ] Current votes, catalyst commitments and host/show status are recorded
- [ ] Evidence links are attached
- [ ] Pruthvi recommends stop, extend or promote

The actual promotion/rejection decision happens via the #campaigns Slack message once
the Lite milestone completes — this issue is the tracking record, not the trigger.`,
    labelIds: [GROWTH_LABEL_IDS.strategyOpsAndPlanning, GROWTH_LABEL_IDS.distributionAndOutreach],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 5,
  },
];

const LITE_RELATIONS: IssueRelationTemplate[] = [
  { type: "blocks", from: "campaignDirectionGuardrails", to: "publicInvitationPost" },
  { type: "blocks", from: "campaignDirectionGuardrails", to: "researchThread" },
  { type: "blocks", from: "campaignDirectionGuardrails", to: "catalystResearchOutreach" },
  { type: "blocks", from: "campaignDirectionGuardrails", to: "communitySupporterOutreach" },
  { type: "related", from: "liteTrackingPromotionDecision", to: "catalystResearchOutreach" },
  { type: "related", from: "liteTrackingPromotionDecision", to: "communitySupporterOutreach" },
];

// Simple tier issue set — unchanged from the original flat "Simple Campaign Template 2"
// (moved here from template.ts verbatim; only the milestone/promotion wrapping is new).
// Every issue assigned to Pruthvi, matching today's convention (no per-role assignee
// mapping yet — see docs/features/campaign-ops/architecture.md "Future: campaign role registry").
const SIMPLE_ISSUES: TierIssueTemplate[] = [
  {
    key: "campaignDirection",
    title: "Campaign Direction from Airtable – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Confirm that campaign direction for \`[Guest Name] x [Host / Podcast Name]\` is filled in Airtable before execution starts in Linear.

Brian's note: research and campaign direction should happen in Airtable by filling the important fields in the Nominations table. Linear should not duplicate that work.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Campaign Type: [Campaign Type]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]
Decay Rate: [Decay Rate]
Campaign Launch Date: [Campaign Launch Date]
Campaign Priority: [Campaign Priority]

## Stakeholders

Content / Publishing: Pruthvi
Approval: Brian
Design: Dagim
Automation: Arnob

## Simple checklist

- [ ] Airtable direction fields complete
- [ ] Direction approved
- [ ] Linear execution ready

## Done means

Airtable direction is complete and Brian has approved the campaign direction.

## Agent instructions

Pull campaign direction from Airtable. Do not ask Pruthvi to rewrite research and thesis again inside Linear. Use Linear only to confirm direction and execute campaign assets.`,
    labelIds: [GROWTH_LABEL_IDS.copy, GROWTH_LABEL_IDS.contentAndCopy, GROWTH_LABEL_IDS.strategyOpsAndPlanning],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
  {
    key: "publicInvitationPost",
    title: "Public Invitation Post – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Create and publish the public invitation post for \`[Guest Name] x [Host / Podcast Name]\`.

Direction comes from Airtable. Linear is only for execution, approval, design handoff, and publishing.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]

## Stakeholders

Content / Publishing: Pruthvi
Approval: Brian
Design: Dagim
Automation: Arnob

## Simple checklist

- [ ] Copy ready
- [ ] Copy approved
- [ ] Visual brief ready
- [ ] Visual ready
- [ ] Visual approved
- [ ] Published/scheduled
- [ ] Live/scheduled link added

## Done means

Copy approved, visual approved, and post published/scheduled with link added.

## Agent instructions

Initial assignee: Pruthvi.
Use Airtable fields for direction.
Do not create separate approval, brief, or publish issues.
Move the campaign stage as work moves: Copy → Copy Review → Visual Brief → Design → Visual Review → Ready to Publish → Published.`,
    labelIds: [
      GROWTH_LABEL_IDS.copy,
      GROWTH_LABEL_IDS.contentAndCopy,
      GROWTH_LABEL_IDS.designAndVisualAssets,
      GROWTH_LABEL_IDS.distributionAndOutreach,
    ],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
  {
    key: "narrativeThread",
    title: "Narrative Thread – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Create and publish the narrative thread for \`[Guest Name] x [Host / Podcast Name]\`.

Direction comes from Airtable. Linear is only for execution, approval, design handoff if needed, and publishing.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]

## Stakeholders

Content / Publishing: Pruthvi
Approval: Brian
Design: Dagim
Automation: Arnob

## Simple checklist

- [ ] Copy ready
- [ ] Copy approved
- [ ] Visual brief ready
- [ ] Visual ready
- [ ] Visual approved
- [ ] Published/scheduled
- [ ] Live/scheduled link added

## Done means

Thread copy approved, visual approved if used, and thread published/scheduled with link added.

## Agent instructions

Initial assignee: Pruthvi.
Use Airtable fields for direction.
Do not create separate approval, brief, or publish issues.
If no visual is needed, skip visual stages and move from Copy Review to Ready to Publish / Published.`,
    labelIds: [
      GROWTH_LABEL_IDS.copy,
      GROWTH_LABEL_IDS.contentAndCopy,
      GROWTH_LABEL_IDS.designAndVisualAssets,
      GROWTH_LABEL_IDS.distributionAndOutreach,
    ],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
  {
    key: "memeRagebaitBatch",
    title: "Meme / Ragebait Batch – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Create and publish the meme/ragebait batch for \`[Guest Name] x [Host / Podcast Name]\`.

Direction comes from Airtable. Linear is only for execution, approval, design handoff, and publishing.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]

## Stakeholders

Content / Publishing: Pruthvi
Approval: Brian
Design: Dagim
Automation: Arnob

## Simple checklist

- [ ] Concepts/copy ready
- [ ] Concepts/copy approved
- [ ] Visual briefs ready
- [ ] Visual batch ready
- [ ] Visual batch approved
- [ ] Published/scheduled
- [ ] Live/scheduled links added

## Done means

Concepts/copy approved, visuals approved, and posts published/scheduled with links added.

## Agent instructions

Initial assignee: Pruthvi.
Use Airtable fields for direction.
Do not create separate approval, brief, or publish issues.
Only create design sub-issues if the batch becomes heavy enough that Dagim needs separate tracking.`,
    labelIds: [
      GROWTH_LABEL_IDS.copy,
      GROWTH_LABEL_IDS.contentAndCopy,
      GROWTH_LABEL_IDS.designAndVisualAssets,
      GROWTH_LABEL_IDS.distributionAndOutreach,
    ],
    priority: HIGH,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
  {
    key: "socialProofQuoteAsset",
    title: "Social Proof / Catalyst Quote Asset – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Create and publish the social proof / catalyst quote asset for \`[Guest Name] x [Host / Podcast Name]\`.

Direction comes from Airtable. Linear is only for execution, approval, design handoff, and publishing.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]

## Stakeholders

Content / Publishing: Pruthvi
Approval: Brian
Design: Dagim
Automation: Arnob

## Simple checklist

- [ ] Quote/support signals selected
- [ ] Framing/copy approved
- [ ] Visual brief ready
- [ ] Visual ready
- [ ] Visual approved
- [ ] Published/scheduled
- [ ] Live/scheduled link added

## Done means

Framing/copy approved, visual approved, and asset published/scheduled with link added.

## Agent instructions

Initial assignee: Pruthvi.
Use Airtable fields for direction.
Do not create separate approval, brief, or publish issues.
Use safe wording like "public support", "support signals", or "visible demand" unless exact supporter numbers are backed by data.`,
    labelIds: [
      GROWTH_LABEL_IDS.copy,
      GROWTH_LABEL_IDS.contentAndCopy,
      GROWTH_LABEL_IDS.designAndVisualAssets,
      GROWTH_LABEL_IDS.distributionAndOutreach,
    ],
    priority: HIGH,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
  {
    key: "catalystOutreach",
    title: "Catalyst Outreach – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Plan and execute catalyst outreach for \`[Guest Name] x [Host / Podcast Name]\`.

Direction comes from Airtable. Linear is only for outreach execution, approval, and result tracking.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]

## Stakeholders

Content / Execution: Pruthvi
Approval: Brian
Automation: Arnob

## Simple checklist

- [ ] Catalyst list ready
- [ ] Outreach copy ready
- [ ] Outreach plan/copy approved
- [ ] Outreach executed
- [ ] Results summary added

## Done means

Outreach plan approved, outreach executed, and results summary added.

## Agent instructions

Initial assignee: Pruthvi.
Use Airtable fields for direction.
No design flow needed unless a visual asset is separately required.
Do not create separate approval or execution issues.`,
    labelIds: [GROWTH_LABEL_IDS.copy, GROWTH_LABEL_IDS.contentAndCopy, GROWTH_LABEL_IDS.distributionAndOutreach],
    priority: HIGH,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
  {
    key: "emailBoostLoop",
    title: "Email + Boost Loop – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Create the email + boost loop for \`[Guest Name] x [Host / Podcast Name]\`.

Direction comes from Airtable. Linear is only for copy execution, approval, sending/trigger setup, and reporting.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]

## Stakeholders

Content / Execution: Pruthvi
Approval: Brian
Automation: Arnob

## Simple checklist

- [ ] Email/boost copy ready
- [ ] Copy approved
- [ ] Send/trigger logic ready
- [ ] Sent/scheduled/trigger-ready
- [ ] Reporting notes added

## Done means

Copy approved and email/boost loop sent, scheduled, or trigger-ready with notes added.

## Agent instructions

Initial assignee: Pruthvi.
Use Airtable fields for direction.
No design flow needed unless a visual asset is separately required.
Do not create separate approval or sending issues.`,
    labelIds: [GROWTH_LABEL_IDS.copy, GROWTH_LABEL_IDS.contentAndCopy, GROWTH_LABEL_IDS.distributionAndOutreach],
    priority: MEDIUM,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
  {
    key: "launchChecklist",
    title: "Launch Checklist – [Guest Name] x [Host / Podcast Name]",
    description: `## Purpose

Confirm launch readiness and track final campaign launch for \`[Guest Name] x [Host / Podcast Name]\`.

This issue should not duplicate asset work. It only confirms what is ready, what goes live, and what results were captured.

## Direction fields from Airtable

Guest: [Guest Name]
Host / Podcast: [Host / Podcast Name]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]
Decay Rate: [Decay Rate]
Campaign Launch Date: [Campaign Launch Date]
Campaign Priority: [Campaign Priority]

## Stakeholders

Launch / Publishing: Pruthvi
Approval: Brian
Automation: Arnob

## Simple checklist

- [ ] Key assets approved/scheduled
- [ ] Launch order ready
- [ ] Launch order approved
- [ ] Campaign launched/scheduled
- [ ] Live links added
- [ ] Results notes added

## Done means

Launch approved, assets published/scheduled, and links/results added.

## Agent instructions

Initial assignee: Pruthvi.
Use Airtable fields for direction.
Do not add content-writing or design work here.
This issue is only for readiness, launch order, links, and results.`,
    labelIds: [GROWTH_LABEL_IDS.copy, GROWTH_LABEL_IDS.distributionAndOutreach, GROWTH_LABEL_IDS.strategyOpsAndPlanning],
    priority: URGENT,
    assigneeId: GROWTH_USER_IDS.pruthvi,
    dueOffsetDays: 0,
  },
];

const CONTENT_ISSUE_KEYS = [
  "publicInvitationPost",
  "narrativeThread",
  "memeRagebaitBatch",
  "socialProofQuoteAsset",
  "catalystOutreach",
  "emailBoostLoop",
];

const SIMPLE_RELATIONS: IssueRelationTemplate[] = [
  ...CONTENT_ISSUE_KEYS.map((to) => ({ type: "blocks" as const, from: "campaignDirection", to })),
  ...CONTENT_ISSUE_KEYS.map((to) => ({ type: "related" as const, from: "launchChecklist", to })),
];

// Every issue starts in Backlog. Adding a Tier 3 later is one new entry here plus a
// TIER_ORDER slot — no branching logic anywhere else needs to change.
export const DEFAULT_STATE_ID = GROWTH_STATE_IDS.backlog;
// Project "lead" (Linear's project-level equivalent of an assignee) — same person as
// the original template's default issue assignee.
export const DEFAULT_LEAD_ID = GROWTH_USER_IDS.pruthvi;

export const TIERS: Record<CampaignTierKey, TierDefinition> = {
  lite: {
    key: "lite",
    milestoneName: "Tier 1 - Lite Campaign",
    milestoneDescription: "Active from L0. Only Lite issues receive assignees, due dates and #campaigns notifications.",
    issues: LITE_ISSUES,
    relations: LITE_RELATIONS,
  },
  simple: {
    key: "simple",
    milestoneName: "Tier 2 - Simple Campaign",
    milestoneDescription:
      "Created from day one but dormant. Issues are added only on promotion, once the Lite milestone completes and an admin approves.",
    issues: SIMPLE_ISSUES,
    relations: SIMPLE_RELATIONS,
  },
};
