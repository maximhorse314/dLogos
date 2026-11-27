/**
 * Breakdown job — map-reduce via a provider-switchable LLM.
 *
 * Input:  stored episode_transcript_segments (ordered by idx).
 * Output: episode_takeaways (best 3-5 insights) + episode_chapters (≤12) +
 *         episodes.ai_summary.
 *
 * Flow:
 *   1. Load all segments (paginated, 1 000 rows/page).
 *   2. Chunk into ≤25 000-char blocks respecting segment boundaries.
 *   3. Per chunk (sequential): extract 1 insight + chapters.
 *   4. Narrow (single LLM call): pick best 3-5 takeaways + clean chapter list +
 *      an "episode in 30 seconds" summary.
 *   5. Persist: delete-then-insert episode_takeaways + episode_chapters; update
 *      episodes.ai_summary.
 */

import { supabase } from "../supabase";
import { log } from "../log";
import { llmJson } from "./llm";
import { CATEGORY_LABELS } from "./categories";
import { enqueueJob, type EpisodeJob } from "../queue";
import {
  formatHms,
  parseHms,
  chunkSegments,
  groundTakeaways,
  type CandidateTakeaway,
  type Segment,
  type Chunk,
} from "./breakdownHelpers";
import { loadSegments } from "./segments";

// Re-export pure helpers so callers can import them from breakdown.ts if preferred.
export { formatHms, parseHms, chunkSegments } from "./breakdownHelpers";
export type { Segment, Chunk } from "./breakdownHelpers";

/** Clamp the narrow-step summary to something safe to render verbatim. */
export function sanitizeSummary(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (!t) return null;
  if (t.length <= 1200) return t;
  const cut = t.slice(0, 1200);
  return cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

// ---------------------------------------------------------------------------
// Prompt templates (voice ported from episode-breakdown.ts)
// ---------------------------------------------------------------------------

const CATEGORY_VOCAB = CATEGORY_LABELS.join(", ");

// Quality criteria for insights — copied from DEFAULT_INSTRUCTIONS in the app file.
const INSIGHT_INSTRUCTIONS = `Insights: specific, factual, interesting or surprising takeaways that connect to current trends. Max 2 sentences each.`;

const CHUNK_PROMPT = (chunk: Chunk): string => `You are an expert podcast analyst. Analyze this transcript chunk and extract:

1. ONE KEY INSIGHT: The most interesting, surprising, or important takeaway from this chunk. Max 2 sentences. Include 1-2 tags chosen from this vocabulary: ${CATEGORY_VOCAB}. Use only these values. Also include "at_hms": the [h:mm:ss] timestamp marker copied EXACTLY from the text, nearest to where this insight is discussed.

2. 2-4 CHAPTER BOUNDARIES: Topical boundaries within this chunk. For each chapter, copy the [h:mm:ss] timestamp marker EXACTLY as it appears in the text below.

QUALITY CRITERIA:
${INSIGHT_INSTRUCTIONS}

TRANSCRIPT CHUNK (${formatHms(chunk.startMs)} – ${chunk.endMs !== null ? formatHms(chunk.endMs) : "end"}):
${chunk.text}

Return a JSON object:
{
  "insight": { "text": "The insight (1-2 sentences)", "tags": ["Tag1", "Tag2"], "at_hms": "h:mm:ss" },
  "chapters": [
    { "title": "Chapter title", "start_hms": "h:mm:ss" }
  ]
}

Return ONLY valid JSON, no markdown.`;

const NARROW_PROMPT = (
  candidateInsights: Array<{ text: string; tags?: string[] }>,
  candidateChapters: Array<{ title: string; start_hms: string }>
): string => `You are an expert podcast analyst. Given candidate insights and chapters extracted from different parts of a podcast transcript, select the best ones.

CANDIDATE INSIGHTS (pick the best 3-5):
${JSON.stringify(candidateInsights, null, 2)}

CANDIDATE CHAPTERS (deduplicate near-duplicates, keep chronological, max 12):
${JSON.stringify(candidateChapters, null, 2)}

QUALITY CRITERIA:
${INSIGHT_INSTRUCTIONS}

Return a JSON object:
{
  "takeaways": [
    { "text": "Takeaway text", "tags": ["Tag1", "Tag2"], "at_hms": "h:mm:ss" }
  ],
  "chapters": [
    { "title": "Chapter title", "start_hms": "h:mm:ss" }
  ],
  "summary": "3-5 sentence 'episode in 30 seconds' overview"
}

Requirements:
- takeaways: 3-5 items, each with 1-2 tags from the vocabulary; keep tags from the candidates when they are accurate; at_hms must be copied EXACTLY from the chosen candidate insight
- chapters: chronological, max 12, deduplicate near-duplicates, start_hms must be copied EXACTLY from candidate list
- summary: a punchy 3-5 sentence overview of the WHOLE episode a fan reads in 30 seconds. Specific — name the guest's actual arguments, not vague themes. No markdown, no bullet lists.
- Return ONLY valid JSON, no markdown.`;

// ---------------------------------------------------------------------------
// Job handler
// ---------------------------------------------------------------------------

export async function runBreakdownJob(job: EpisodeJob): Promise<void> {
  // 1. Load all segments.
  const segments = await loadSegments(job.episode_id);
  if (segments.length === 0) {
    throw new Error(`No transcript segments found for episode ${job.episode_id}`);
  }

  // 2. Chunk segments.
  const chunks = chunkSegments(segments);
  log.info("breakdown: chunks ready", {
    episode: job.episode_id,
    segments: segments.length,
    chunks: chunks.length,
  });

  // 3. Map step: one LLM call per chunk (sequential).
  const candidateInsights: CandidateTakeaway[] = [];
  const candidateChapters: Array<{ title: string; start_hms: string }> = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    try {
      const result = await llmJson(CHUNK_PROMPT(chunk)) as {
        insight?: CandidateTakeaway;
        chapters?: Array<{ title: string; start_hms: string }>;
      };

      if (result.insight?.text) {
        candidateInsights.push(result.insight);
      }
      if (Array.isArray(result.chapters)) {
        for (const ch of result.chapters) {
          if (ch.title && ch.start_hms) {
            candidateChapters.push(ch);
          }
        }
      }
    } catch (err) {
      // Log and continue — a single chunk failure shouldn't abort the whole episode.
      log.warn("breakdown: chunk llm call failed", {
        episode: job.episode_id,
        chunk: i,
        error: String(err),
      });
    }
  }

  if (candidateInsights.length === 0) {
    throw new Error(`No insights extracted from any chunk for episode ${job.episode_id}`);
  }

  // 4. Narrow step: pick best 3-5 takeaways + clean ≤12-chapter list + summary.
  let takeaways: CandidateTakeaway[] = candidateInsights;
  let finalChapters: Array<{ title: string; start_hms: string }> = candidateChapters;
  let narrowSummary: string | undefined;

  // Always run the narrow step so we get proper deduplication and ordering.
  try {
    const narrowResult = await llmJson(
      NARROW_PROMPT(candidateInsights, candidateChapters)
    ) as {
      takeaways?: CandidateTakeaway[];
      chapters?: Array<{ title: string; start_hms: string }>;
      summary?: string;
    };

    if (Array.isArray(narrowResult.takeaways) && narrowResult.takeaways.length > 0) {
      takeaways = narrowResult.takeaways;
    }
    if (Array.isArray(narrowResult.chapters)) {
      finalChapters = narrowResult.chapters;
    }
    narrowSummary = narrowResult.summary;
  } catch (err) {
    log.warn("breakdown: narrow llm call failed, using raw candidates", {
      episode: job.episode_id,
      error: String(err),
    });
  }

  // Guard against narrow-step hallucinations: drop empty takeaways and any
  // chapter whose start_hms isn't among the chunk-grounded candidates.
  const candidateHms = new Set(candidateChapters.map((c) => c.start_hms));
  finalChapters = finalChapters.filter((ch) => candidateHms.has(ch.start_hms));
  finalChapters = finalChapters.slice(0, 12);

  // 5. Resolve the last segment's end_ms for chapter validation.
  const lastEndMs = segments[segments.length - 1].end_ms;

  // 5a. Parse chapter start_ms and filter invalid ones.
  const lastSegmentStartMs = segments[segments.length - 1].start_ms;

  // Takeaway timestamps: ground at_hms against the chunk-step markers (same
  // anti-hallucination rule) — invalid ones degrade to null, never dropped.
  const insightHms = new Set(
    candidateInsights.map((i) => i.at_hms).filter((v): v is string => !!v)
  );
  const groundedTakeaways = groundTakeaways(
    takeaways,
    insightHms,
    lastEndMs !== null ? lastEndMs : lastSegmentStartMs
  ).slice(0, 5);
  const validatedChapters = finalChapters
    .map((ch) => ({ ...ch, start_ms: parseHms(ch.start_hms) }))
    .filter(
      (ch): ch is { title: string; start_hms: string; start_ms: number } => {
        if (ch.start_ms === null) return false;
        // Drop chapters whose start_ms exceeds the last segment end (or start if end is null)
        const ceiling = lastEndMs !== null ? lastEndMs : lastSegmentStartMs;
        return ch.start_ms <= ceiling;
      }
    );

  // 5b. Persist: delete-then-insert (idempotent).
  const { error: delTakeawaysErr } = await supabase
    .from("episode_takeaways")
    .delete()
    .eq("episode_id", job.episode_id);
  if (delTakeawaysErr) {
    throw new Error(`Failed to clear old takeaways: ${delTakeawaysErr.message}`);
  }

  const { error: delChaptersErr } = await supabase
    .from("episode_chapters")
    .delete()
    .eq("episode_id", job.episode_id);
  if (delChaptersErr) {
    throw new Error(`Failed to clear old chapters: ${delChaptersErr.message}`);
  }

  if (groundedTakeaways.length > 0) {
    const takeawayRows = groundedTakeaways.map((t, idx) => ({
      episode_id: job.episode_id,
      text: t.text,
      tags: t.tags,
      position: idx,
      start_ms: t.start_ms,
    }));
    let { error: insTakeawaysErr } = await supabase
      .from("episode_takeaways")
      .insert(takeawayRows);
    // DB instances that predate the start_ms migration reject the column —
    // retry without it so worker deploys never have to sequence with DDL.
    if (insTakeawaysErr && /start_ms/i.test(insTakeawaysErr.message ?? "")) {
      log.warn("breakdown: start_ms column absent, inserting without timestamps", {
        episode: job.episode_id,
      });
      ({ error: insTakeawaysErr } = await supabase
        .from("episode_takeaways")
        .insert(takeawayRows.map(({ start_ms: _startMs, ...rest }) => rest)));
    }
    if (insTakeawaysErr) {
      throw new Error(`Failed to insert takeaways: ${insTakeawaysErr.message}`);
    }
  }

  if (validatedChapters.length > 0) {
    const chapterRows = validatedChapters.map((ch, idx) => ({
      episode_id: job.episode_id,
      title: ch.title,
      start_ms: ch.start_ms,
      position: idx,
    }));
    const { error: insChaptersErr } = await supabase
      .from("episode_chapters")
      .insert(chapterRows);
    if (insChaptersErr) {
      throw new Error(`Failed to insert chapters: ${insChaptersErr.message}`);
    }
  }

  // 5c. Persist the "episode in 30 seconds" summary (resilient to the column
  // not existing yet — same pattern as the start_ms retry above).
  const summary = sanitizeSummary(narrowSummary);
  if (summary) {
    const { error: sumErr } = await supabase
      .from("episodes")
      .update({ ai_summary: summary, ai_summary_generated_at: new Date().toISOString() })
      .eq("id", job.episode_id);
    if (sumErr && /ai_summary/i.test(sumErr.message ?? "")) {
      log.warn("breakdown: ai_summary column absent, skipping summary persist", {
        episode: job.episode_id,
      });
    } else if (sumErr) {
      throw new Error(`Failed to persist summary: ${sumErr.message}`);
    }
  }

  log.info("breakdown: complete", {
    episode: job.episode_id,
    chunks: chunks.length,
    takeaways: takeaways.length,
    chapters: validatedChapters.length,
    summary: summary ? summary.length : 0,
  });

  // Enqueue factcheck (no-op if already queued/running); best-effort — a
  // failure here must never fail the breakdown job.
  await enqueueJob(job.episode_id, "factcheck").catch((e) =>
    log.warn("factcheck enqueue failed", { error: String(e) })
  );
}
