/** Lexical retrieval for ask-the-episode: no embeddings, term-overlap scoring
 *  over transcript segments with a ±1-segment context window per hit. */

export interface AskSegment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  text: string;
}

const STOP = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "to",
  "in",
  "on",
  "at",
  "is",
  "are",
  "was",
  "were",
  "what",
  "who",
  "how",
  "why",
  "did",
  "they",
  "say",
  "about",
  "it",
  "this",
  "that",
  "do",
  "does",
]);

function terms(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export function hmsToSeconds(hms: string): number {
  const parts = hms.split(":").map(Number);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function fmtHms(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function selectContext(
  segments: AskSegment[],
  question: string,
  maxChars = 12000
): { context: string } {
  const qTerms = new Set(terms(question));
  const scored = segments.map((seg, i) => {
    const sTerms = terms(seg.text);
    let hits = 0;
    for (const t of sTerms) if (qTerms.has(t)) hits++;
    return { i, score: sTerms.length ? hits / Math.sqrt(sTerms.length) : 0 };
  });
  const top = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
  const include = new Set<number>();
  for (const { i } of top)
    for (let j = Math.max(0, i - 1); j <= Math.min(segments.length - 1, i + 1); j++)
      include.add(j);

  const ordered = Array.from(include).sort((a, b) => a - b);
  const blocks: string[] = [];
  let used = 0;
  for (const i of ordered) {
    const seg = segments[i];
    const line = `[${fmtHms(seg.start_ms)}]${seg.speaker ? ` (${seg.speaker})` : ""} ${seg.text}`;
    if (used + line.length > maxChars) break;
    blocks.push(line);
    used += line.length;
  }
  return { context: blocks.join("\n") };
}

export function extractCitations(answer: string): Array<{ hms: string; seconds: number }> {
  const seen = new Set<string>();
  const out: Array<{ hms: string; seconds: number }> = [];
  const re = /\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(answer)) !== null) {
    if (!seen.has(m[1])) {
      seen.add(m[1]);
      out.push({ hms: m[1], seconds: hmsToSeconds(m[1]) });
    }
  }
  return out;
}
