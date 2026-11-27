/**
 * Factcheck job — extract check-worthy factual claims from the transcript and
 * verdict them from model knowledge (no web search yet; the UI carries a
 * disclaimer). Map: up to 2 candidate claims per chunk. Reduce: pick the 4-8
 * most significant, final verdicts + short explanations + optional source.
 */
import { supabase } from "../supabase";
import { log } from "../log";
import { llmJson, activeProvider } from "./llm";
import { loadSegments } from "./segments";
import type { EpisodeJob } from "../queue";
import { formatHms, parseHms, chunkSegments, type Chunk } from "./breakdownHelpers";

const VERDICTS = new Set(["verified", "context", "disputed"]);

export interface ValidClaim {
  claim: string;
  verdict: "verified" | "context" | "disputed";
  explanation: string;
  source_name: string | null;
  source_url: string | null;
  start_ms: number | null;
}

export function validateClaims(raw: unknown, allowedHms: Set<string>, ceilingMs: number): ValidClaim[] {
  const claims = (raw as { claims?: unknown[] })?.claims;
  if (!Array.isArray(claims)) return [];
  const out: ValidClaim[] = [];
  for (const c of claims as Array<Record<string, unknown>>) {
    const claim = typeof c.claim === "string" ? c.claim.trim() : "";
    const explanation = typeof c.explanation === "string" ? c.explanation.trim() : "";
    const verdict = typeof c.verdict === "string" ? c.verdict : "";
    if (!claim || !explanation || !VERDICTS.has(verdict)) continue;
    let start_ms: number | null = null;
    if (typeof c.at_hms === "string" && allowedHms.has(c.at_hms)) {
      const parsed = parseHms(c.at_hms);
      if (parsed !== null && parsed <= ceilingMs) start_ms = parsed;
    }
    const rawUrl = typeof c.source_url === "string" ? c.source_url.trim() : "";
    const source_url = /^https:\/\//i.test(rawUrl) ? rawUrl : null;
    out.push({
      claim,
      verdict: verdict as ValidClaim["verdict"],
      explanation,
      source_name: typeof c.source_name === "string" && c.source_name.trim() ? c.source_name.trim() : null,
      source_url,
      start_ms,
    });
    if (out.length === 8) break;
  }
  return out;
}

const CHUNK_PROMPT = (chunk: Chunk): string => `You are a rigorous fact-checker reviewing a podcast transcript chunk.

Extract UP TO 2 specific, check-worthy FACTUAL CLAIMS made by a speaker (statistics, historical facts, scientific statements, concrete assertions about companies/people). Skip opinions, predictions, and vague statements. For each claim give a preliminary verdict from your knowledge:
- "verified": consistent with well-established facts
- "context": partly true but missing important context
- "disputed": contradicts well-established facts

Also copy "at_hms": the [h:mm:ss] marker EXACTLY as it appears nearest the claim.

TRANSCRIPT CHUNK (${formatHms(chunk.startMs)} – ${chunk.endMs !== null ? formatHms(chunk.endMs) : "end"}):
${chunk.text}

Return ONLY valid JSON:
{ "claims": [ { "claim": "…", "verdict": "verified|context|disputed", "explanation": "1-2 sentences", "at_hms": "h:mm:ss", "source_name": "optional well-known source", "source_url": "optional https URL you are confident exists" } ] }
If there are no check-worthy claims, return { "claims": [] }.`;

const NARROW_PROMPT = (candidates: unknown[]): string => `You are a rigorous fact-checker. From these candidate claims extracted from one podcast episode, select the 4-8 MOST significant and interesting (dedupe near-duplicates). Re-check each verdict carefully; keep explanations to 1-2 sentences; keep at_hms EXACTLY as given in the candidate. Only include source_name/source_url when you are confident the source is real; otherwise omit them.

CANDIDATES:
${JSON.stringify(candidates, null, 2)}

Return ONLY valid JSON in the same { "claims": [...] } shape.`;

export async function runFactcheckJob(job: EpisodeJob): Promise<void> {
  const segments = await loadSegments(job.episode_id);
  if (segments.length === 0) throw new Error(`No transcript segments for episode ${job.episode_id}`);
  const chunks = chunkSegments(segments);

  const candidates: Array<Record<string, unknown>> = [];
  for (let i = 0; i < chunks.length; i++) {
    try {
      const result = (await llmJson(CHUNK_PROMPT(chunks[i]))) as { claims?: Array<Record<string, unknown>> };
      if (Array.isArray(result.claims)) candidates.push(...result.claims);
    } catch (err) {
      log.warn("factcheck: chunk llm call failed", { episode: job.episode_id, chunk: i, error: String(err) });
    }
  }
  if (candidates.length === 0) {
    log.info("factcheck: no check-worthy claims found", { episode: job.episode_id });
    return; // legitimate empty outcome — job completes, no rows
  }

  let narrowed: unknown = { claims: candidates };
  try {
    narrowed = await llmJson(NARROW_PROMPT(candidates));
  } catch (err) {
    log.warn("factcheck: narrow llm call failed, using raw candidates", { episode: job.episode_id, error: String(err) });
  }

  const allowedHms = new Set(
    candidates.map((c) => c.at_hms).filter((v): v is string => typeof v === "string")
  );
  const last = segments[segments.length - 1];
  const claims = validateClaims(narrowed, allowedHms, last.end_ms ?? last.start_ms);

  const { error: delErr } = await supabase.from("episode_claims").delete().eq("episode_id", job.episode_id);
  // Pre-migration DB instances lack the table — log-and-skip, never fail the job.
  if (delErr && /episode_claims/i.test(delErr.message ?? "")) {
    log.warn("factcheck: episode_claims table absent, skipping persist", { episode: job.episode_id });
    return; // nothing to persist into — job completes without rows
  }
  if (delErr) throw new Error(`Failed to clear old claims: ${delErr.message}`);
  if (claims.length > 0) {
    const model = activeProvider().model;
    const rows = claims.map((c, idx) => ({ episode_id: job.episode_id, position: idx, model, ...c }));
    const { error: insErr } = await supabase.from("episode_claims").insert(rows);
    // Pre-migration DB instances lack the table — log-and-skip, never fail the job.
    if (insErr && /episode_claims/i.test(insErr.message ?? "")) {
      log.warn("factcheck: episode_claims table absent, skipping persist", { episode: job.episode_id });
    } else if (insErr) {
      throw new Error(`Failed to insert claims: ${insErr.message}`);
    }
  }
  log.info("factcheck: complete", { episode: job.episode_id, claims: claims.length });
}
