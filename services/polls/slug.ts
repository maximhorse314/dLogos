/**
 * Poll permalink slugs.
 *
 * Minted ONCE at insert and never rewritten by an edit. A shared link that rots
 * is worse than a slug that reads slightly stale, so `pollSlug` is not called
 * from any update path — enforced by `POLLS_UPDATABLE_COLUMNS` omitting `slug`.
 *
 * Shape follows the podcasts convention: readable stem + short suffix, e.g.
 * `which-mic-should-saylor-take-first-a3f21b`.
 */

const STOP_AT = 64;

export function slugifyQuestion(question: string): string {
  const stem = question
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (stem.length <= STOP_AT) return stem;
  // Cut on a word boundary so the tail is not a fragment of a word.
  const cut = stem.slice(0, STOP_AT);
  const lastDash = cut.lastIndexOf("-");
  return lastDash > 20 ? cut.slice(0, lastDash) : cut;
}

/**
 * `suffix` must be caller-supplied (a uuid fragment at insert time). Deliberately
 * not generated in here: this module is imported by SSR paths, and a random or
 * time-based value computed during render is the g116 hydration class.
 */
export function pollSlug(question: string, suffix: string): string {
  const stem = slugifyQuestion(question);
  const tail = suffix.replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase();
  if (!stem) return `poll-${tail}`;
  return `${stem}-${tail}`;
}

export function isValidPollSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 96;
}
