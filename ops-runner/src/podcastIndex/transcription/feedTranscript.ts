/**
 * ops-runner/src/podcastIndex/transcription/feedTranscript.ts
 * Publisher transcripts from <podcast:transcript> (SRT, WebVTT, Podcasting 2.0
 * JSON). Ported unchanged from worker/src/transcripts/parse.ts when transcription
 * moved to ops-runner (podcast index P2); the worker copy is deleted.
 */

export interface TranscriptSegment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  text: string;
}

// ---------------------------------------------------------------------------
// Timestamp helpers
// ---------------------------------------------------------------------------

/**
 * Parses SRT-style `00:00:01,000` or VTT-style `00:00:01.000` timestamps.
 * Also handles `h:mm:ss,ms` forms like `01:02:03,450`.
 */
function parseTimestamp(ts: string): number {
  // Normalize: replace comma with dot (SRT uses comma, VTT uses dot)
  const normalized = ts.replace(",", ".");
  const parts = normalized.split(":");
  if (parts.length < 2 || parts.length > 3) {
    throw new Error(`Invalid timestamp: ${ts}`);
  }
  let hours = 0;
  let minutes: number;
  let seconds: number;
  if (parts.length === 3) {
    hours = parseInt(parts[0], 10);
    minutes = parseInt(parts[1], 10);
    seconds = parseFloat(parts[2]);
  } else {
    minutes = parseInt(parts[0], 10);
    seconds = parseFloat(parts[1]);
  }
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
}

// ---------------------------------------------------------------------------
// Speaker prefix extraction
// Applied to the first line of cue text.
// Matches: "Name: rest" where Name starts with uppercase.
// ---------------------------------------------------------------------------

const SPEAKER_PREFIX_RE = /^([A-Z][\w .']{1,30}):\s([\s\S]*)$/;

function extractSpeaker(text: string): { speaker: string | null; text: string } {
  const match = SPEAKER_PREFIX_RE.exec(text);
  if (match) {
    return { speaker: match[1], text: match[2] };
  }
  return { speaker: null, text };
}

// ---------------------------------------------------------------------------
// Format detection
// ---------------------------------------------------------------------------

/**
 * Detects the transcript format from MIME type first, then by content sniffing.
 * Returns null when the format cannot be determined.
 */
export function detectTranscriptFormat(
  mime: string | null,
  content: string
): "srt" | "vtt" | "json" | null {
  // MIME-based detection (case-insensitive substring match)
  if (mime) {
    const m = mime.toLowerCase();
    if (m.includes("srt")) return "srt";
    if (m.includes("vtt")) return "vtt";
    if (m.includes("json")) return "json";
  }

  // Content sniffing
  const trimmed = content.trimStart();

  if (trimmed.startsWith("WEBVTT")) return "vtt";
  if (trimmed.startsWith("{")) return "json";
  // SRT: look for --> with comma-based timestamps (distinguishes from VTT)
  if (/\d{2}:\d{2}:\d{2},\d{3}\s+-->/.test(trimmed)) return "srt";

  return null;
}

// ---------------------------------------------------------------------------
// SRT parser
// ---------------------------------------------------------------------------

/**
 * Parses SRT content into transcript segments.
 * - idx is sequential 0..n-1 AFTER filtering empty cues (not the SRT cue number)
 * - Multi-line cue text is joined with a space
 * - Speaker prefix `Name: ` on the first line is extracted into speaker field
 */
export function parseSrt(content: string): TranscriptSegment[] {
  // Publisher SRT files commonly use CRLF; cue splitting relies on \n\n.
  content = content.replace(/\r\n/g, "\n");
  // Split on blank lines to get cue blocks
  const blocks = content.trim().split(/\n\n+/);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block.trim().split(/\n/);
    if (lines.length < 2) continue;

    // Find the timestamp line (contains -->)
    let tsLineIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes("-->")) {
        tsLineIdx = i;
        break;
      }
    }
    if (tsLineIdx === -1) continue;

    // Parse timestamps
    const tsParts = lines[tsLineIdx].split(/\s+-->\s+/);
    if (tsParts.length !== 2) continue;

    let start_ms: number;
    let end_ms: number;
    try {
      start_ms = parseTimestamp(tsParts[0].trim());
      end_ms = parseTimestamp(tsParts[1].trim());
    } catch {
      continue;
    }

    // Text lines come after the timestamp line
    const textLines = lines.slice(tsLineIdx + 1);
    const rawText = textLines.join(" ").trim();
    if (!rawText) continue;

    const { speaker, text } = extractSpeaker(rawText);

    segments.push({
      idx: segments.length, // will be 0..n-1
      start_ms,
      end_ms,
      speaker,
      text,
    });
  }

  return segments;
}

// ---------------------------------------------------------------------------
// VTT parser
// ---------------------------------------------------------------------------

/**
 * Parses WebVTT content into transcript segments.
 * - Skips the WEBVTT header block and any NOTE/STYLE blocks
 * - Strips cue identifiers (lines before the timestamp that don't contain -->)
 * - Supports <v Speaker> voice tags and Name: text prefix for speaker extraction
 * - Multi-line cue text joined with a space
 */
export function parseVtt(content: string): TranscriptSegment[] {
  content = content.replace(/\r\n/g, "\n");
  // Split on blank lines
  const blocks = content.trim().split(/\n\n+/);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block.trim().split(/\n/);
    if (lines.length === 0) continue;

    // Skip the WEBVTT header block, NOTE blocks, STYLE blocks
    if (
      lines[0].startsWith("WEBVTT") ||
      lines[0].startsWith("NOTE") ||
      lines[0].startsWith("STYLE")
    ) {
      continue;
    }

    // Find the timestamp line (contains -->)
    let tsLineIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes("-->")) {
        tsLineIdx = i;
        break;
      }
    }
    if (tsLineIdx === -1) continue;

    // Parse timestamps
    const tsParts = lines[tsLineIdx].split(/\s+-->\s+/);
    if (tsParts.length !== 2) continue;

    let start_ms: number;
    let end_ms: number;
    try {
      // VTT uses dot separator — parseTimestamp handles both
      start_ms = parseTimestamp(tsParts[0].trim());
      // VTT may have settings after the end timestamp (e.g. "00:00:04.500 align:left")
      const endTs = tsParts[1].trim().split(/\s/)[0];
      end_ms = parseTimestamp(endTs);
    } catch {
      continue;
    }

    // Text lines come after the timestamp line
    const textLines = lines.slice(tsLineIdx + 1);
    if (textLines.length === 0) continue;

    // Check for <v Speaker> voice tag on the first text line
    let speaker: string | null = null;
    const firstLine = textLines[0];
    const voiceTagMatch = /^<v ([^>]+)>([\s\S]*)$/.exec(firstLine);

    let processedLines: string[];
    if (voiceTagMatch) {
      speaker = voiceTagMatch[1].trim();
      const remainder = voiceTagMatch[2].replace(/<\/v>/g, "").trim();
      processedLines = remainder ? [remainder, ...textLines.slice(1)] : textLines.slice(1);
    } else {
      processedLines = textLines;
    }

    const rawText = processedLines.join(" ").trim();
    if (!rawText) continue;

    // If no voice tag, try Name: prefix extraction
    if (speaker === null) {
      const extracted = extractSpeaker(rawText);
      speaker = extracted.speaker;
      const finalText = extracted.text;

      segments.push({
        idx: segments.length,
        start_ms,
        end_ms,
        speaker,
        text: finalText,
      });
    } else {
      segments.push({
        idx: segments.length,
        start_ms,
        end_ms,
        speaker,
        text: rawText,
      });
    }
  }

  return segments;
}

// ---------------------------------------------------------------------------
// JSON parser (Podcasting 2.0)
// ---------------------------------------------------------------------------

/**
 * Parses a Podcasting-2.0 JSON transcript.
 * Expected shape: `{ segments: [{ startTime, endTime, speaker?, body|text }] }`
 * Also accepts `start`/`end` as second-variant keys for timestamps.
 * Throws if the input is not valid JSON or lacks a recognizable segments array.
 */
export function parseTranscriptJson(content: string): TranscriptSegment[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (e) {
    throw new Error(`Invalid JSON transcript: ${(e as Error).message}`);
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Transcript JSON must be an object");
  }

  const obj = parsed as Record<string, unknown>;

  if (!("segments" in obj)) {
    throw new Error("Transcript JSON missing 'segments' array");
  }

  if (!Array.isArray(obj.segments)) {
    throw new Error("Transcript JSON 'segments' must be an array");
  }

  const segments: TranscriptSegment[] = [];

  for (const seg of obj.segments as unknown[]) {
    if (typeof seg !== "object" || seg === null) continue;
    const s = seg as Record<string, unknown>;

    // Text: prefer body, fall back to text
    const rawText = (s.body ?? s.text ?? "") as string;
    if (!rawText.trim()) continue;

    // Start time: prefer startTime, fall back to start (both in seconds)
    const startSec = (s.startTime ?? s.start ?? 0) as number;
    // End time: prefer endTime, fall back to end; null if absent
    const endSec = s.endTime != null ? (s.endTime as number) : s.end != null ? (s.end as number) : null;

    segments.push({
      idx: segments.length,
      start_ms: Math.round(startSec * 1000),
      end_ms: endSec != null ? Math.round(endSec * 1000) : null,
      speaker: typeof s.speaker === "string" && s.speaker ? s.speaker : null,
      text: rawText.trim(),
    });
  }

  return segments;
}

// ---------------------------------------------------------------------------
// Top-level dispatcher
// ---------------------------------------------------------------------------

/**
 * Detects format and dispatches to the appropriate parser.
 * Throws "Unknown transcript format" if format cannot be determined.
 */
export function parseTranscript(mime: string | null, content: string): TranscriptSegment[] {
  const fmt = detectTranscriptFormat(mime, content);
  if (!fmt) {
    throw new Error("Unknown transcript format");
  }
  const parsers = {
    srt: parseSrt,
    vtt: parseVtt,
    json: parseTranscriptJson,
  } as const;
  return parsers[fmt](content);
}

/** A segment as replace_episode_transcript stores it: `speaker` is the display name, `speaker_label` the raw label. */
export interface StoredSegment extends TranscriptSegment {
  speaker_label: string | null;
}

export function feedSegmentsToStored(segments: TranscriptSegment[]): StoredSegment[] {
  return segments.map((s, i) => ({ ...s, idx: i, speaker_label: s.speaker }));
}
