// ops-runner/src/podcastIndex/speakers/text.ts
// Names, quotes and show notes for speaker resolution (spec §6.2). Pure.
import { nameFold, nameNorm, nameTokens } from "@/schemas/podcast-index";
import { extractNameCandidates } from "../transcription/keyterms";

export { nameNorm, nameTokens };
export const fold = nameFold;

/** A raw diarization label ("Speaker 0"), never a person's name. */
export const GENERIC_LABEL = /^speaker[\s_-]*\d+$/i;
const JUNK_NAME =
  /^(the\s+)?(host|guest|speaker|interviewer|co-?host|narrator|announcer|unknown|caller|producer|audience|man|woman|voice|sponsor)\b/i;

/** Letters and digits only, single-spaced: the form quotes and transcripts are compared in. */
export function squash(s: string | null | undefined): string {
  return s ? fold(s).replace(/[^a-z0-9]+/g, " ").trim() : "";
}

/** Not a person's name: a role word, a diarization label, digits, a handle, or too short or long. */
export function isJunkName(name: string): boolean {
  const n = name.trim();
  return n.length < 3 || n.length > 80 || GENERIC_LABEL.test(n) || JUNK_NAME.test(n) || /[0-9@#/]/.test(n);
}

const tokenSet = (s: string) => new Set(s.split(" ").filter(Boolean));

/**
 * The quote occurs in the (already squashed, space-padded) haystack and
 * contains a token of the name. A real line that does not name anyone proves
 * nothing about who is speaking.
 */
export function evidenceNamesPerson(quote: string, name: string, squashedHaystack: string): boolean {
  const q = squash(quote);
  if (q.length < 8 || !squashedHaystack.includes(q)) return false;
  const words = tokenSet(q);
  return nameTokens(name).some((t) => t.length >= 3 && squash(t).split(" ").every((part) => words.has(part)));
}

/** The full name (two tokens or more) appears as whole words in one of the texts. */
export function creditedIn(name: string, ...texts: Array<string | null | undefined>): boolean {
  const needle = squash(nameNorm(name));
  if (needle.split(" ").length < 2) return false;
  return texts.some((t) => ` ${squash(t)} `.includes(` ${needle} `));
}

/** The first token of the name (3+ letters) that the quote uses as a whole word. */
export function firstNameTokenIn(quote: string, name: string): string | null {
  const words = tokenSet(squash(quote));
  return nameTokens(name).find((t) => t.length >= 3 && squash(t).split(" ").every((part) => words.has(part))) ?? null;
}

const NON_PROFILE_PATHS = new Set(["i", "intent", "search", "home", "hashtag", "explore", "share", "status"]);
// Not preceded by a host character: "dropbox.com/s/abc" is not x.com/s.
const X_URL = /(?<![A-Za-z0-9_-])(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/gi;
const AT_HANDLE = /(^|[^A-Za-z0-9_@.])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/g;

/** X handles named in show notes, lowercased, without the "@". */
export function extractXHandles(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(X_URL)) out.add(m[1].toLowerCase());
  for (const m of text.matchAll(AT_HANDLE)) out.add(m[2].toLowerCase());
  return Array.from(out).filter((h) => !NON_PROFILE_PATHS.has(h));
}

const DLOGOS_APP_PATHS = new Set([
  "podcasts", "explore", "speakers", "blog", "about", "about-us", "faq", "links", "sponsors", "nominate", "spin",
  "swipe", "topics", "polls", "d", "api", "terms", "privacy", "podcasters", "for-fans", "for-beneficiaries",
  "pledges", "notifications", "profiles", "prototypes", "admin",
]);
const DLOGOS_LINK = /dlogos\.xyz\/(?:profiles\/)?([a-z0-9][a-z0-9-]{1,80})(?![a-z0-9-])/gi;

/** dlogos.xyz profile slugs linked from show notes (bare or /profiles/ form), app paths skipped. */
export function extractDlogosSlugs(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(DLOGOS_LINK)) out.add(m[1].toLowerCase());
  return Array.from(out).filter((s) => !DLOGOS_APP_PATHS.has(s));
}

/** Capitalized name runs in the title, then the description (the keyterm extractor), deduped by nameNorm. */
export function metadataNames(title: string, description: string | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of [...extractNameCandidates(title), ...extractNameCandidates(description)]) {
    const key = nameNorm(n);
    if (!key || seen.has(key) || isJunkName(n)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}
