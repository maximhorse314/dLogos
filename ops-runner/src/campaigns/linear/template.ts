import { substitutePlaceholders } from "../substitutePlaceholders";
import type { CampaignVars } from "../types";
import type { CampaignLiteOverview } from "@/schemas/seeding";
import { TIERS } from "./tiers";

// The deterministic (non-AI) sections of the Lite-tier project overview — identical in
// shape across every campaign, just placeholder-substituted. Carries no "connect Slack
// channel" notice — Lite has no dedicated channel at all (updates go to the shared
// #campaigns/#page-seeding channels instead). That notice belongs to the promotion step,
// which re-renders the overview once a Simple-tier channel exists (not built yet).
const DETERMINISTIC_SECTIONS = `## Campaign details

Campaign Type: [Campaign Type]
Nomination Page: [Nomination Page URL]
Primary Angle: [Primary Angle]
Why Now Trigger: [Why Now Trigger]
Community / Niche: [Community / Niche]
Decay Rate: [Decay Rate]
Campaign Launch Date: [Campaign Launch Date]
Campaign Priority: [Campaign Priority]

## Operating model

This project contains both campaign tiers from day one:

* Tier 1 — Lite Campaign: active now
* Tier 2 — Simple Campaign: created, dormant until promotion

Only Lite issues receive owners and dates. Simple issues are added, assigned and dated
only on promotion.

## Promotion gate

Move this campaign to Tier 2 only when all three are true (informational judging
criteria — not enforced automatically, and can change):

1. [Host / Podcast Name]'s host/show team is onboard and ready to push it.
2. At least 3 catalysts have explicitly agreed to push or publicly support the campaign.
3. The nomination page has a meaningful number of verified votes.

## Source of truth

Airtable is the campaign source of truth.
Linear is the execution layer.

## Default stakeholders

* Content Owner: Pruthvi
* Publishing Owner: Pruthvi
* Approval Owner: Brian
* Design Owner: Dagim
* Automation / Airtable → Linear Agent Owner: Arnob

## Operating rule

Linear stores ownership, dates, status, blockers and live links. Detailed research,
copy, target lists, outreach scripts and visual briefs remain in Drive/Airtable.`;

function addDays(base: Date, days: number): string {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

/** "L0: <date>", "L+3: <date>", … — one line per distinct due-date offset in the Lite
 *  tier's issue templates, in ascending order. Mirrors the real reference projects'
 *  "Lite timing" section, computed instead of hand-maintained. */
function buildLiteTimingSection(startDate: Date): string {
  const offsets = [...new Set(TIERS.lite.issues.map((i) => i.dueOffsetDays))].sort((a, b) => a - b);
  const lines = offsets.map((days) => `* **L${days === 0 ? "0" : `+${days}`}:** ${addDays(startDate, days)}`);
  return `## Lite timing\n\n${lines.join("\n")}`;
}

function buildOptionalSection(title: string, body: string): string {
  return body.trim() ? `## ${title}\n\n${body.trim()}\n\n` : "";
}

function buildOptionalListSection(title: string, items: string[]): string {
  if (!items.length) return "";
  return `## ${title}\n\n${items.map((i) => `* ${i}`).join("\n")}\n\n`;
}

/**
 * Assemble the full Lite project overview: the AI-generated sections (always "why this
 * campaign" / "lite campaign goal"; situationally guardrails/debate-spine/proof-
 * threshold) followed by the deterministic sections, all placeholder-substituted.
 *
 * `overview` is null when generation was skipped or failed (see
 * campaigns/linear/generateOverview.ts) — the deterministic sections still render, just
 * without the AI-authored framing, rather than blocking Linear project creation.
 */
export function buildLiteOverviewContent(
  vars: CampaignVars,
  opts: { overview: CampaignLiteOverview | null; startDate: Date },
): string {
  const { overview, startDate } = opts;

  const why = overview?.why_this_campaign?.trim();
  const goal = overview?.lite_campaign_goal?.trim();

  const aiSections = [
    `## Why this campaign\n\n${why || "_Generation unavailable — fill in manually._"}\n\n`,
    `## Lite campaign goal\n\n${goal || "_Generation unavailable — fill in manually._"}\n\n`,
    buildOptionalListSection("Editorial guardrails", overview?.editorial_guardrails ?? []),
    buildOptionalSection("Debate / conversation spine", overview?.debate_spine ?? ""),
    buildOptionalListSection("Proof threshold before direct show-side handoff", overview?.proof_threshold ?? []),
  ].join("");

  const body = `${aiSections}${buildLiteTimingSection(startDate)}\n\n${DETERMINISTIC_SECTIONS}`;
  return substitutePlaceholders(body, vars);
}

/**
 * Prepends the "connect Slack channel" notice to an already-rendered overview at
 * promotion time — this is the ONE thing the Lite overview deliberately omits, since
 * there's no channel to connect until now. `existingContent` is whatever
 * buildLiteOverviewContent produced at Lite time (re-fetched from Linear, not
 * regenerated — promotion never re-runs the AI generation, so the "why this campaign"/
 * goal text can't drift from what Lite time actually said).
 */
export function prependSlackConnectBanner(
  existingContent: string,
  channel: { name: string; url: string },
): string {
  const banner =
    `> ⚠️ **ACTION REQUIRED:** Connect Slack channel to the project. Linear (right side ` +
    `panel) → Connect Slack channel → **#${channel.name}** (${channel.url}) → turn on all notifications.`;
  return `${banner}\n\n${existingContent}`;
}
