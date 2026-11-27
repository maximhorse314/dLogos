import { generateStructured } from "../structured";
import { debugFixtureFor } from "../structured/debugFixtures";
import { callService } from "@/lib/services/callService";
import { pollOptionPool, type PollCandidate } from "@/services/polls";
import { PollProbeSchema, PollGenerateSchema, type PollProbe, type PollGenerate } from "@/schemas/seeding";
import { formatCategorySlugRegistryForPrompt, normalizeCategorySlugs } from "@/constants/categories";
import { POLL_ARCHETYPES, BANNED_QUESTION_PATTERNS, violatesBannedShape, pickArchetype, archetypeInstruction, exampleQuestionFor, type PollArchetype } from "@/constants/pollArchetypes";

/**
 * Stages 1 and 2: is anything happening to this subject, and if so, what should
 * the room be asked about it.
 */

export interface ProbeResult {
  probe: PollProbe;
  stats: { provider: string; model?: string; tokens_in: number; tokens_out: number };
}

/**
 * Stage 1. The grounded question. A candidate whose probe comes back
 * `has_news: false` is SKIPPED — never written up from the model's general
 * knowledge, because "trending" then stops meaning anything.
 */
export async function probeSubject(
  candidate: PollCandidate,
  freshnessDays: number,
  providerOverride?: string,
  debug = false,
): Promise<ProbeResult> {
  // Debug returns the registry fixture WITHOUT touching a model, the same
  // contract /ai/generate honours. Without this the "no model was called"
  // message the admin sees would be false and a non-prod run would spend money.
  if (debug) {
    return {
      probe: PollProbeSchema.parse(debugFixtureFor("polls.trending_probe")),
      stats: { provider: "debug", model: "debug-sim", tokens_in: 0, tokens_out: 0 },
    };
  }

  const result = await generateStructured<PollProbe>({
    schema: PollProbeSchema,
    promptKey: "polls.trending_probe",
    variables: {
      subject_name: candidate.name,
      subject_type: candidate.subjectType,
      subject_context: candidate.context || candidate.name,
      freshness_days: String(freshnessDays),
    },
    providerOverride: providerOverride as never,
  });
  return {
    probe: result.data,
    stats: {
      provider: result.stats.provider,
      model: result.stats.model,
      tokens_in: result.stats.tokens_in,
      tokens_out: result.stats.tokens_out,
    },
  };
}

export interface GenerateResult {
  poll: PollGenerate;
  archetype: PollArchetype;
  stats: { provider: string; model?: string; tokens_in: number; tokens_out: number };
}

/** Stage 2. */
export async function generatePoll(
  candidate: PollCandidate,
  probe: PollProbe,
  openArchetypeKeys: string[],
  enabledArchetypes: string[],
  seed: number,
  providerOverride?: string,
  debug = false,
): Promise<GenerateResult | null> {
  const archetype = pickArchetype(candidate.subjectType, openArchetypeKeys, enabledArchetypes, seed);
  if (!archetype) return null;

  if (debug) {
    // Build the debug poll FROM THE CHOSEN ARCHETYPE rather than from one fixed
    // fixture. The fixture is a single question, so a debug run used to write
    // the same poll about every subject and the board read as if the generator
    // could only ask one thing. Debug exists to preview the flow; previewing it
    // with the variety the registry actually encodes is the point.
    const fixture = PollGenerateSchema.parse(debugFixtureFor("polls.generate"));
    return {
      poll: {
        ...fixture,
        kind: archetype.kind,
        question: exampleQuestionFor(archetype, candidate.name),
        stake: `Debug preview of the ${archetype.label} shape.`,
        options: archetype.exampleOptions.map((label) => ({ label })),
        // The subject's OWN taxonomy wins here, the reverse of the live path.
        // There the model has read the news and knows more than the row; here
        // the "model" is one fixed fixture, so its single category would tag
        // every poll in the run identically and make the category facet a row
        // of one pill.
        categories: candidate.categories.length ? candidate.categories : fixture.categories,
      },
      archetype,
      stats: { provider: "debug", model: "debug-sim", tokens_in: 0, tokens_out: 0 },
    };
  }

  const optionPool = (await callService(pollOptionPool, candidate)).data;

  const result = await generateStructured<PollGenerate>({
    schema: PollGenerateSchema,
    promptKey: "polls.generate",
    variables: {
      subject_name: candidate.name,
      subject_type: candidate.subjectType,
      subject_context: candidate.context || candidate.name,
      news_summary: probe.summary || "",
      news_items: probe.items
        .map((i) => `- ${i.title} (${i.publisher ?? "source"}): ${i.url}`)
        .join("\n"),
      // Shape + an example of the voice + the swap test that stops the model
      // writing one templated question for every subject in the run.
      archetype_instruction: archetypeInstruction(archetype, candidate.name),
      option_pool: optionPool || "(no constrained pool; use plain descriptive options)",
      category_registry: formatCategorySlugRegistryForPrompt(),
      banned_shapes: BANNED_QUESTION_PATTERNS.map((r) => r.source).join(" | "),
    },
    providerOverride: providerOverride as never,
  });

  return {
    poll: result.data,
    archetype,
    stats: {
      provider: result.stats.provider,
      model: result.stats.model,
      tokens_in: result.stats.tokens_in,
      tokens_out: result.stats.tokens_out,
    },
  };
}

export interface ValidationResult {
  ok: boolean;
  reason?: string;
  categories: string[];
}

/**
 * Server-side gate on what came back. The prompt states the rules; this
 * enforces them — a prompt instruction is guidance, a check is a rule.
 */
export function validateGenerated(
  poll: PollGenerate,
  opts: { requireEvidence: boolean; optionCountMin: number; optionCountMax: number },
): ValidationResult {
  const categories = normalizeCategorySlugs(poll.categories).slice(0, 3);

  if (violatesBannedShape(poll.question)) {
    return { ok: false, reason: "banned_question_shape", categories };
  }
  if (!poll.question.trim().endsWith("?")) {
    return { ok: false, reason: "not_a_question", categories };
  }
  if (poll.options.length < opts.optionCountMin || poll.options.length > opts.optionCountMax) {
    return { ok: false, reason: "option_count_out_of_range", categories };
  }
  const labels = new Set(poll.options.map((o) => o.label.trim().toLowerCase()));
  if (labels.size !== poll.options.length) {
    return { ok: false, reason: "duplicate_options", categories };
  }
  if (opts.requireEvidence && poll.evidence.length === 0) {
    return { ok: false, reason: "no_evidence", categories };
  }
  return { ok: true, categories };
}

export const ALL_ARCHETYPE_KEYS = POLL_ARCHETYPES.map((a) => a.key);
