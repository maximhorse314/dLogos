// ops-runner/src/podcastIndex/transcription/keyterms.ts
// Names to send Deepgram as keyterms (spec §6.1): correctly spelled names are
// what speaker resolution needs. Sources in P2: the podcast host (when it reads
// as a person, not a domain), nominees with recent votes on this show, and
// capitalized name runs in the title and description. <podcast:person> tags
// join in P3 (plan deviation 7).
import { MAX_KEYTERMS } from "./deepgram";

const LEADING_FILLER = new Set([
  "The", "A", "An", "In", "On", "With", "And", "Episode", "Ep", "Part", "How", "Why", "What", "When", "Who",
  "Where", "This", "That", "Our", "My", "Your", "Live", "Special", "Bonus", "New", "Is", "Are", "Of", "For",
  "From", "To", "At", "By", "Inside", "Ask", "Show",
]);
// A capitalized word may carry inner capitals or an apostrophe: McClellan, DeSantis, O'Brien.
const WORD = "[A-Z][a-z'’]*(?:[A-Z][a-z'’]+)*";
const NAME_RUN = new RegExp(`\\b(${WORD}(?:\\s+${WORD}){1,3})\\b`, "g");

export function extractNameCandidates(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const match of text.matchAll(NAME_RUN)) {
    let words = match[1].split(/\s+/);
    while (words.length > 0 && LEADING_FILLER.has(words[0])) words = words.slice(1);
    if (words.length >= 2) out.push(words.join(" "));
  }
  return out;
}

export function looksLikePersonName(s: string | null | undefined): boolean {
  if (!s) return false;
  const words = s.trim().split(/\s+/);
  return words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Z][a-zA-Z'’-]+$/.test(w)) && !/[.@\d]/.test(s);
}

export function buildKeyterms(input: { host: string | null; nominees: string[]; title: string; description: string | null }): string[] {
  const ordered = [
    ...(looksLikePersonName(input.host) ? [input.host as string] : []),
    ...input.nominees,
    ...extractNameCandidates(input.title),
    ...extractNameCandidates(input.description),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ordered) {
    const term = raw.replace(/\s+/g, " ").trim();
    const key = term.toLowerCase();
    if (term.length < 3 || term.length > 50 || seen.has(key)) continue;
    seen.add(key);
    out.push(term);
    if (out.length === MAX_KEYTERMS) break;
  }
  return out;
}
