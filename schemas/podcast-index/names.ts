// schemas/podcast-index/names.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports nothing.
 *
 * The one way a person's name is folded into a grouping key. ops-runner
 * writes episode_speakers.name_norm with it and the admin review routes write
 * profile_aliases.alias_norm with it; an alias only ever matches when both
 * sides fold identically, so there is exactly one implementation.
 */
const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "prof", "sir", "dame", "rev"]);
const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "phd", "md"]);

/** Lowercase, accents folded, curly apostrophes straightened, whitespace collapsed. */
export function nameFold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** A person's grouping key: folded, punctuation dropped (hyphens and apostrophes kept), honorifics and suffixes removed. */
export function nameNorm(name: string): string {
  const words = nameFold(name)
    .replace(/[^a-z0-9'\- ]+/g, " ")
    .split(" ")
    .map((w) => w.replace(/^[-']+|[-']+$/g, ""))
    .filter(Boolean);
  while (words.length > 1 && HONORIFICS.has(words[0])) words.shift();
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words.pop();
  return words.join(" ");
}

export function nameTokens(name: string): string[] {
  const n = nameNorm(name);
  return n ? n.split(" ") : [];
}
