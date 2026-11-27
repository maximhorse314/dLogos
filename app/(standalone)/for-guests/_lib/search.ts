/**
 * The speaker search's relevance gate, kept pure so it is tested on its own.
 *
 * `/api/v2/profiles/search` can rank unrelated high-follower people first
 * for a query it cannot match (a ranking bug with a fix in review, PR #2190):
 * search "Ana Reyes" and the first results can be Elon Musk and Barack Obama.
 * A page whose one job is "find YOUR page" cannot show those, so it keeps
 * only the people the query actually names.
 */

/** Titles people type before a name and that no profile name carries. */
const HONORIFICS = new Set(["dr", "mr", "mrs", "ms", "prof", "sir"]);

/** Anything that is not a letter or digit, in any script. Built at runtime: the `u` flag postdates the ES5 target. */
const NON_WORD = new RegExp("[^\\p{L}\\p{N}]+", "u");
/** The combining marks NFKD splits accents into. */
const COMBINING = /[\u0300-\u036f]/g;

/** Lowercased, accent-free words of letters and digits. */
function words(text: string): string[] {
  return text.normalize("NFKD").replace(COMBINING, "").toLowerCase().split(NON_WORD).filter(Boolean);
}

/**
 * Whether a result answers the query: every word of the query (two letters
 * or more, titles aside) starts a word of the person's name, or appears in
 * their handle or their name written as one word ("lexfridman").
 */
export function matchesQuery(person: { name: string; handle: string }, query: string): boolean {
  const asked = words(query).filter((w) => w.length >= 2 && !HONORIFICS.has(w));
  if (asked.length === 0) return false;
  const nameWords = words(person.name);
  const joined = nameWords.join("");
  const handle = person.handle.toLowerCase().replace(/^@/, "");
  return asked.every(
    (q) => nameWords.some((w) => w.startsWith(q)) || joined.includes(q) || (handle.length > 0 && handle.includes(q)),
  );
}
