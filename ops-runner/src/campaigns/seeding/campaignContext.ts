// Turns the Airtable NOMINATIONS row into a prompt-ready research block, selecting
// ONLY the fields that section actually needs.
//
// WHY THIS EXISTS: seeding prompts previously knew only {podcast_name, nominee_name,
// handle}. With that little grounding the model invents — on a real staging activation
// why_this_matters described California's Legislative Analyst as an expert on
// "housing, zoning, and urban development" while the campaign was about a SaaS tax.
// The researched facts were on the Airtable row the whole time.
//
// WHY IT IS PER-SECTION: a single blanket block is baggage. Segment/channel analysis is
// useful for picking catalysts and useless for writing an updates timeline; public
// demand posts matter for finding embedded media and not for explaining why a
// conversation matters. Irrelevant context costs tokens on every generation and dilutes
// the instructions that do apply — one observed run already sent 155k input tokens.
//
// ONLY the campaign-activate path has an Airtable record; the admin Seeding modal does
// not. So the block is always OPTIONAL: `campaign_context` is declared allowEmpty and
// every template says the section may be empty.

import type { PromptKey } from "@/constants/ai_prompt_registry";

type Field = readonly [airtableColumn: string, promptLabel: string];

// ── Field vocabulary ─────────────────────────────────────────────────────────────
const TOPIC_TITLE: Field = ["[AI] Topic Title", "Working topic title"];
const WHY_NOW: Field = ["[AI] Why Now Hook", "Why now"];
const ANGLES: Field = ["Conversation Angles", "Conversation angles"];
const NEWS: Field = ["[AI] E1 News Evidence", "News evidence"];
const PUBLIC_DEMAND: Field = ["[AI] E3 Public Evidence", "Public demand signals"];
const REFERENCES: Field = ["[AI] E5 Reference Evidence", "Prior appearances / references"];
const INTENT: Field = ["[AI] E6 Intent Evidence", "Intent signals"];
const DEMAND_DRIVER: Field = ["Demand Driver", "Demand driver"];
const WINDOW: Field = ["[AI] Window Close Note", "Timeliness window"];
const BRAND_RISK: Field = ["[AI] Brand Risk Notes", "Brand risk notes"];
const SENSITIVITY: Field = ["Risk / Sensitivity", "Risk / sensitivity"];
const STP: Field = ["[AI] STP Analysis", "Segments, channels and messaging angles"];

/**
 * What each section is actually being asked to produce decides what it gets.
 * Anything not listed is deliberately withheld — see the header.
 *
 * Only nomination prompts appear here. Podcast sections describe the show and speaker
 * sections describe the person; neither is about this specific pairing, so campaign
 * research does not apply to them.
 */
const FIELDS_BY_PROMPT: Partial<Record<PromptKey, readonly Field[]>> = {
  // Argues why THIS conversation matters now, and cites sources.
  // Excludes STP/public-demand (marketing reach, not rationale).
  "nomination.why_this_matters": [TOPIC_TITLE, WHY_NOW, ANGLES, NEWS, WINDOW, DEMAND_DRIVER],

  // Invents discussion topics + questions. Angles are the raw material; the risk notes
  // are a guardrail on what NOT to ask. Excludes all demand/reach evidence.
  "nomination.topics_questions": [TOPIC_TITLE, WHY_NOW, ANGLES, BRAND_RISK, SENSITIVITY],

  // Hunts for real posts proving public demand — so it gets exactly the evidence
  // fields. Excludes STP, angles, and risk notes (nothing to do with finding posts).
  "nomination.embedded_media": [NEWS, PUBLIC_DEMAND, REFERENCES, INTENT, DEMAND_DRIVER],

  // Writes a momentum timeline tied to real, dateable events.
  // Excludes STP/angles/references.
  "nomination.updates": [WHY_NOW, NEWS, WINDOW, DEMAND_DRIVER],

  // Picks people/orgs who could amplify. STP (who to reach, on which channel) is
  // relevant HERE AND NOWHERE ELSE. Excludes news/window/topic title.
  "nomination.catalysts": [STP, PUBLIC_DEMAND, REFERENCES, SENSITIVITY],

  // The Lite project overview needs the broadest view of any prompt here — it's
  // arguing the campaign's whole premise, not one narrow section — so it takes the
  // rationale fields (why-now/angles/news/window/demand) AND the risk fields
  // (sensitivity/brand-risk), which no other prompt combines.
  "campaign.liteOverview": [TOPIC_TITLE, WHY_NOW, ANGLES, NEWS, WINDOW, DEMAND_DRIVER, SENSITIVITY, BRAND_RISK],
};

/** Per-field cap. STP Analysis alone can exceed 3k chars; without a cap one field
 *  could dominate the prompt. Truncation is marked so the model knows it is a prefix. */
const MAX_FIELD_CHARS = 1200;
/** Whole-block cap, so a fat row can't crowd out the task instructions. */
const MAX_BLOCK_CHARS = 6000;

/**
 * Coerce an Airtable cell to text.
 *
 * MUST handle arrays and numbers, not just strings: Airtable returns arrays for
 * multiple-select / lookup / multipleRecordLinks / rollup fields and numbers for
 * formula fields. Several selected keys are select-shaped by name ("Demand Driver",
 * "Risk / Sensitivity"), and string-only handling would drop exactly the grounding this
 * module exists to provide — silently, since the block is allowed to be empty.
 */
function clean(value: unknown, limit: number): string {
  let text: string;
  if (typeof value === "string") {
    text = value;
  } else if (typeof value === "number" || typeof value === "boolean") {
    text = String(value);
  } else if (Array.isArray(value)) {
    // Multi-select / lookup: keep primitive members, drop nested objects
    // (attachment/record payloads are noise in a prompt).
    text = value
      .filter((v) => typeof v === "string" || typeof v === "number")
      .map((v) => String(v).trim())
      .filter(Boolean)
      .join(", ");
  } else {
    return "";
  }
  const trimmed = text.trim();
  if (!trimmed) return "";
  // Airtable "empty" sentinels seen on real rows.
  if (trimmed === "-" || trimmed.toLowerCase() === "n/a") return "";
  return trimmed.length > limit ? `${trimmed.slice(0, limit)}… [truncated]` : trimmed;
}

/**
 * Compose the research block for one prompt. Returns "" when the prompt takes no
 * campaign context (podcast/speaker sections) or the row carries nothing useful for it
 * — the same value the admin path produces, so callers must treat empty as normal.
 */
export function formatCampaignContext(
  fields: Record<string, unknown> | undefined | null,
  promptKey: PromptKey,
): string {
  const selected = FIELDS_BY_PROMPT[promptKey];
  if (!fields || !selected) return "";
  const lines: string[] = [];
  for (const [key, label] of selected) {
    const value = clean(fields[key], MAX_FIELD_CHARS);
    if (!value) continue;
    // Multi-line values (the STP table, angle lists) read far better indented under
    // their label than jammed onto one line.
    lines.push(value.includes("\n") ? `${label}:\n${value}` : `${label}: ${value}`);
  }
  if (lines.length === 0) return "";
  const block = lines.join("\n\n");
  return block.length > MAX_BLOCK_CHARS ? `${block.slice(0, MAX_BLOCK_CHARS)}… [truncated]` : block;
}

/** Exposed for tests + the registry-coverage assertion. */
export const CAMPAIGN_CONTEXT_PROMPT_KEYS = Object.keys(FIELDS_BY_PROMPT) as PromptKey[];
