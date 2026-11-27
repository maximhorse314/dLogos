/**
 * Pure helpers for the breakdown job — no side effects, no imports of config/supabase.
 * Exported separately so tests can import them without triggering env-var validation.
 */

// ---------------------------------------------------------------------------
// Time formatting
// ---------------------------------------------------------------------------

/** Format milliseconds as h:mm:ss — always includes hours digit(s), e.g. "0:12:05". */
export function formatHms(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * Parse "h:mm:ss" (or "hh:mm:ss" or "mm:ss") back to milliseconds.
 * Returns null on garbage input.
 */
export function parseHms(hms: string): number | null {
  if (!hms || typeof hms !== "string") return null;
  const trimmed = hms.trim();
  const parts = trimmed.split(":");
  if (parts.length === 3) {
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const s = parseInt(parts[2], 10);
    if (isNaN(h) || isNaN(m) || isNaN(s)) return null;
    if (m < 0 || m > 59 || s < 0 || s > 59) return null;
    return (h * 3600 + m * 60 + s) * 1000;
  }
  if (parts.length === 2) {
    const m = parseInt(parts[0], 10);
    const s = parseInt(parts[1], 10);
    if (isNaN(m) || isNaN(s)) return null;
    if (m < 0 || s < 0 || s > 59) return null;
    return (m * 60 + s) * 1000;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Takeaway grounding
// ---------------------------------------------------------------------------

export interface CandidateTakeaway {
  text: string;
  tags?: string[];
  /** [h:mm:ss] marker copied from the transcript where the insight is discussed. */
  at_hms?: string;
}

/**
 * Validate narrowed takeaways: drop empties, and resolve `at_hms` to
 * `start_ms` ONLY when it matches a chunk-grounded candidate marker and
 * falls within the episode (same anti-hallucination rule as chapters).
 * An invalid/missing timestamp degrades to null — never drops the takeaway.
 */
export function groundTakeaways(
  takeaways: CandidateTakeaway[],
  candidateHms: Set<string>,
  ceilingMs: number
): Array<{ text: string; tags: string[]; start_ms: number | null }> {
  return takeaways
    .filter((t) => t.text?.trim())
    .map((t) => {
      const grounded = t.at_hms && candidateHms.has(t.at_hms) ? parseHms(t.at_hms) : null;
      return {
        text: t.text,
        tags: t.tags ?? [],
        start_ms: grounded !== null && grounded <= ceilingMs ? grounded : null,
      };
    });
}

// ---------------------------------------------------------------------------
// Segment chunking
// ---------------------------------------------------------------------------

export interface Segment {
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  text: string;
}

export interface Chunk {
  text: string;
  startMs: number;
  endMs: number | null;
}

/**
 * Group transcript segments into ≤maxChars chunks, never splitting a segment.
 * Each line is formatted as `[h:mm:ss] (Speaker) sentence` (omits `(Speaker)` when null).
 * Returns [] for empty input.
 */
export function chunkSegments(segments: Segment[], maxChars = 25_000): Chunk[] {
  if (!segments.length) return [];

  const chunks: Chunk[] = [];
  let currentLines: string[] = [];
  let currentChars = 0;
  let chunkStartMs: number = segments[0].start_ms;
  let chunkEndMs: number | null = segments[0].end_ms;

  for (const seg of segments) {
    const hms = formatHms(seg.start_ms);
    const line = seg.speaker
      ? `[${hms}] (${seg.speaker}) ${seg.text}`
      : `[${hms}] ${seg.text}`;

    // If adding this line would exceed maxChars and we already have content, flush.
    if (currentLines.length > 0 && currentChars + line.length + 1 > maxChars) {
      chunks.push({
        text: currentLines.join("\n"),
        startMs: chunkStartMs,
        endMs: chunkEndMs,
      });
      currentLines = [];
      currentChars = 0;
      chunkStartMs = seg.start_ms;
      chunkEndMs = seg.end_ms;
    }

    currentLines.push(line);
    currentChars += line.length + 1; // +1 for newline
    if (seg.end_ms !== null) {
      chunkEndMs = seg.end_ms;
    }
  }

  if (currentLines.length > 0) {
    chunks.push({
      text: currentLines.join("\n"),
      startMs: chunkStartMs,
      endMs: chunkEndMs,
    });
  }

  return chunks;
}
