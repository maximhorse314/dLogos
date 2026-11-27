// ops-runner/src/podcastIndex/speakers/naming.ts
// Spec §6.2 Step 2: one LLM call names every label. A name survives only when
// its quote is found in the transcript, title or description AND contains the
// name; otherwise the label is "unnamed". That turns a hallucinated name into
// no name instead of a wrong one. The quote also tells us how the episode
// said the name: "Jamie" is one token even if the model returned "Jamie Dimon".
import { SpeakerNamingSchema, type NameSource, type SpeakerNaming, type SpeakerRole } from "@/schemas/podcast-index";
import { renderCandidates, type SpeakerCandidate } from "./candidates";
import { labelSamples, labelStats, openingWindow, renderLabels, type LabelStat, type SpeakerSegment } from "./labels";
import type { Generate, LlmUsage } from "./llm";
import { creditedIn, evidenceNamesPerson, firstNameTokenIn, isJunkName, nameNorm, squash } from "./text";

export const DESCRIPTION_CHARS = 2_000;
export const MIN_NAME_CONFIDENCE = 0.5;
const PUBLISHER_LABEL_CONFIDENCE = 0.6;
/**
 * A first-name-only quote takes the full name from the title or description
 * only for a voice that talks like a guest. A producer addressed as "Jamie"
 * says a few lines; crediting him with the nominee's surname would link him to
 * the nominee and print that name over his lines (Review Focus #1).
 */
export const METADATA_NAME_MIN_MS = 5 * 60_000;

export interface NamingContext {
  podcastName: string;
  title: string;
  description: string | null;
  candidates: SpeakerCandidate[];
  /** The labels to name (locked labels are left out by the caller). */
  stats: LabelStat[];
  segments: SpeakerSegment[];
}

export interface NamedLabel {
  label: string;
  /** null = unnamed. */
  name: string | null;
  /** How the episode said it: the full name, or the one token it used. */
  spokenNorm: string | null;
  /** The title, description, quote or publisher label carries the full name. */
  fullName: boolean;
  candidateKey: string | null;
  role: SpeakerRole;
  confidence: number;
  descriptor: string;
  evidence: string | null;
  nameSource: NameSource;
}

export function namingVariables(ctx: NamingContext): Record<string, string> {
  const opening = openingWindow(ctx.segments, labelStats(ctx.segments));
  return {
    podcast_name: ctx.podcastName || "(unknown)",
    episode_title: ctx.title || "(untitled)",
    episode_description: (ctx.description ?? "").slice(0, DESCRIPTION_CHARS) || "(none)",
    candidates: renderCandidates(ctx.candidates),
    labels: renderLabels(ctx.stats),
    opening: opening.text || "(empty)",
    samples: labelSamples(ctx.segments, ctx.stats, opening.endMs),
  };
}

/** The whole transcript, squashed once and space-padded, for quote checks. */
export function transcriptHaystack(segments: SpeakerSegment[]): string {
  return ` ${segments.map((s) => squash(s.text)).join(" ")} `;
}

export function verifyNaming(out: SpeakerNaming, ctx: NamingContext, haystack: string): NamedLabel[] {
  const meta = ` ${squash(ctx.title)} ${squash(ctx.description)} `;
  const byLabel = new Map<string, SpeakerNaming["speakers"][number]>();
  for (const s of out.speakers) if (!byLabel.has(s.label)) byLabel.set(s.label, s);
  const byKey = new Map(ctx.candidates.map((c) => [c.key, c]));

  return ctx.stats.map((st): NamedLabel => {
    const item = byLabel.get(st.label);
    const unnamed: NamedLabel = {
      label: st.label, name: null, spokenNorm: null, fullName: false, candidateKey: null,
      role: item?.role ?? "unknown", confidence: item?.confidence ?? 0, descriptor: "", evidence: null, nameSource: "transcript",
    };
    // A feed transcript labels voices with names: the publisher's label is the evidence.
    const publisherName = !st.generic && !isJunkName(st.label) ? st.label : null;

    if (!item) {
      if (!publisherName) return unnamed;
      const norm = nameNorm(publisherName);
      return { ...unnamed, name: publisherName, spokenNorm: norm, fullName: norm.includes(" "), confidence: PUBLISHER_LABEL_CONFIDENCE, evidence: publisherName, nameSource: "feed_transcript" };
    }

    const cand = item.candidate_key ? byKey.get(item.candidate_key) ?? null : null;
    const name = (cand?.name ?? item.name ?? "").trim();
    if (!name || isJunkName(name) || item.confidence < MIN_NAME_CONFIDENCE) return unnamed;
    const norm = nameNorm(name);
    const descriptor = item.descriptor.trim();

    if (publisherName && nameNorm(publisherName) === norm) {
      return { ...unnamed, name, spokenNorm: norm, fullName: norm.includes(" "), candidateKey: cand?.key ?? null, descriptor, evidence: publisherName, nameSource: "feed_transcript" };
    }
    if (!evidenceNamesPerson(item.evidence, name, haystack) && !evidenceNamesPerson(item.evidence, name, meta)) return unnamed;

    const fullName =
      creditedIn(name, item.evidence) || (creditedIn(name, ctx.title, ctx.description) && st.speakingMs >= METADATA_NAME_MIN_MS);
    const spokenNorm = fullName ? norm : firstNameTokenIn(item.evidence, name) ?? norm.split(" ")[0];
    // When the episode only said "Jamie", the transcript says "Jamie", not the
    // model's guess at a surname: show the word the episode used.
    const shown = fullName ? name : name.split(/\s+/).find((w) => nameNorm(w) === spokenNorm) ?? name;
    const nameSource: NameSource =
      fullName && creditedIn(name, ctx.title) ? "title" : fullName && creditedIn(name, ctx.description) ? "description" : "transcript";
    return {
      label: st.label, name: shown, spokenNorm, fullName, candidateKey: cand?.key ?? null,
      role: item.role, confidence: item.confidence, descriptor, evidence: item.evidence, nameSource,
    };
  });
}

export async function nameLabels(generate: Generate, ctx: NamingContext): Promise<{ named: NamedLabel[]; usage: LlmUsage }> {
  const { data, usage } = await generate({ promptKey: "episode.speakers", variables: namingVariables(ctx), schema: SpeakerNamingSchema });
  return { named: verifyNaming(data, ctx, transcriptHaystack(ctx.segments)), usage };
}
