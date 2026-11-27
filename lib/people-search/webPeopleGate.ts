// lib/people-search/webPeopleGate.ts
//
// Relevance gate for the web-people auto-fire (spec D1, revised 2026-07-02).
// The original "<3 local results" count gate never fired against a fuzzy
// local index — ES returns 3+ loose name matches for almost any query
// (e.g. "nikol pashinyan" → Nikki Haley, Niko McCarty, Nilay Patel, …),
// suppressing web search exactly when the person ISN'T on dLogos. The real
// question is whether any local result plausibly IS the person: fire only
// when none name-matches the query. Found-locally queries still never pay
// for an LLM call.

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** True when some candidate string (a local result's name + handle) matches
 *  the query: EVERY query token is a prefix of one of the candidate's tokens.
 *  "sam alt" matches "Sam Altman sama"; "nikol pashinyan" does NOT match
 *  "Nikki Haley nikkihaley". */
export function hasCloseLocalMatch(
  query: string,
  candidates: Array<string | null | undefined>,
): boolean {
  const q = tokens(query);
  if (q.length === 0) return false;
  return candidates.some((c) => {
    if (!c) return false;
    const hay = tokens(c);
    return q.every((qt) => hay.some((h) => h.startsWith(qt)));
  });
}

/** Build the match string for one local speaker row (either surface's shape). */
export function localResultMatchText(r: {
  first_name?: string | null;
  last_name?: string | null;
  x_handle?: string | null;
}): string {
  return [r.first_name, r.last_name, (r.x_handle ?? "").replace(/^@/, "")]
    .filter(Boolean)
    .join(" ");
}
