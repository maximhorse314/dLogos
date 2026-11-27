// ops-runner/src/podcastIndex/speakers/labels.ts
// Per-label statistics and the transcript context the naming prompt sees
// (spec §6.2 Step 2): speaking time, turns, first turn, the opening 10-20
// minutes, and the first turns of voices that start late. Pure.
import { GENERIC_LABEL } from "./text";

export interface SpeakerSegment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  speaker_label: string | null;
  text: string;
}

export interface LabelStat {
  label: string;
  /** What the transcript shows today ("Speaker 0", or a name from an earlier run or the publisher). */
  display: string;
  speakingMs: number;
  turns: number;
  firstSpokenMs: number;
  /** The label is raw diarization output, not a name. */
  generic: boolean;
}

export const OPENING_MS = 10 * 60_000;
export const WIDE_OPENING_MS = 20 * 60_000;
export const MAX_OPENING_CHARS = 25_000;
export const SAMPLE_CHARS = 600;

/** A voice's stable key: the raw diarization label, or the publisher's name in a feed transcript. */
export function labelOf(s: SpeakerSegment): string | null {
  return s.speaker_label ?? s.speaker ?? null;
}

export function labelStats(segments: SpeakerSegment[]): LabelStat[] {
  const stats = new Map<string, LabelStat>();
  let previous: string | null = null;
  segments.forEach((s, i) => {
    const label = labelOf(s);
    if (!label) {
      previous = null;
      return;
    }
    const end = s.end_ms ?? segments[i + 1]?.start_ms ?? s.start_ms;
    let st = stats.get(label);
    if (!st) {
      const display = s.speaker ?? label;
      st = { label, display, speakingMs: 0, turns: 0, firstSpokenMs: s.start_ms, generic: GENERIC_LABEL.test(display.trim()) };
      stats.set(label, st);
    }
    st.speakingMs += Math.max(0, end - s.start_ms);
    if (label !== previous) st.turns++;
    previous = label;
  });
  return Array.from(stats.values()).sort((a, b) => a.firstSpokenMs - b.firstSpokenMs);
}

export function formatHms(ms: number): string {
  const t = Math.floor(ms / 1000);
  return [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

/** The first 10 minutes; 20 when there are more than two voices or one starts late. */
export function openingWindow(segments: SpeakerSegment[], stats: LabelStat[]): { text: string; endMs: number } {
  const late = stats.some((s) => s.firstSpokenMs >= OPENING_MS);
  const capMs = stats.length > 2 || late ? WIDE_OPENING_MS : OPENING_MS;
  const lines: string[] = [];
  let used = 0;
  let endMs = 0;
  for (const s of segments) {
    if (s.start_ms >= capMs) break;
    const line = `[${formatHms(s.start_ms)}] (${labelOf(s) ?? "?"}) ${s.text}`;
    const cost = line.length + (lines.length > 0 ? 1 : 0);
    if (used + cost > MAX_OPENING_CHARS) break;
    lines.push(line);
    used += cost;
    endMs = s.end_ms ?? s.start_ms;
  }
  return { text: lines.join("\n"), endMs };
}

/**
 * For each voice that first speaks after the opening: the first two times it
 * takes a turn, each with the line before it (where people are introduced or
 * addressed by name).
 */
export function labelSamples(segments: SpeakerSegment[], stats: LabelStat[], afterMs: number): string {
  const blocks: string[] = [];
  for (const st of stats) {
    if (st.firstSpokenMs < afterMs) continue;
    const passages: string[] = [];
    for (let i = 0; i < segments.length && passages.length < 2; i++) {
      const s = segments[i];
      if (labelOf(s) !== st.label) continue;
      const before = i > 0 ? segments[i - 1] : null;
      if (before && labelOf(before) === st.label) continue;
      const text = [before ? `(${labelOf(before) ?? "?"}) ${before.text}` : "", `(${st.label}) ${s.text}`].filter(Boolean).join(" / ");
      passages.push(`[${formatHms(s.start_ms)}] ${text.slice(0, SAMPLE_CHARS)}`);
    }
    blocks.push(`${st.label}:\n${passages.join("\n")}`);
  }
  return blocks.length > 0 ? blocks.join("\n\n") : "(none)";
}

export function renderLabels(stats: LabelStat[]): string {
  return stats
    .map((s) => {
      const current = !s.generic && s.display !== s.label ? ` (currently "${s.display}")` : "";
      return `${s.label}${current}: ${Math.round(s.speakingMs / 60_000)} min speaking, ${s.turns} turns, first at ${formatHms(s.firstSpokenMs)}`;
    })
    .join("\n");
}
