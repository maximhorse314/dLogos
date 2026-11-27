/**
 * Formatting helpers for the persona pages (`app/(standalone)/<persona>`),
 * shared by the server markup and the islands. /for-hosts and /for-guests
 * still carry their own copies (docs/tech-debt.md); new pages import these.
 */

/** Whole-number counts with separators, the same on server and client. */
export function formatWhole(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** "1 vote", "1,284 votes". */
export function plural(n: number, one: string, many: string): string {
  return `${formatWhole(n)} ${n === 1 ? one : many}`;
}

/** Dollars from cents: "$0.50", "$2.50", "$47.50", "$950". Whole dollars drop the cents. */
export function formatDollars(cents: number): string {
  const dollars = Math.round(cents) / 100;
  return Number.isInteger(dollars)
    ? `$${dollars.toLocaleString("en-US")}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A letter in any script. Built at runtime: the `u` flag postdates the ES5 target. */
const LETTER = new RegExp("\\p{L}", "u");

/**
 * Up to two initials from the letters in a name: "Ana Reyes" gives "AR".
 * Words without a letter (an emoji, a flag, "|") are skipped, so a name
 * decorated with symbols still gets clean initials.
 */
export function letterInitials(name: string): string {
  const firsts = name
    .split(/\s+/)
    .map((word) => word.match(LETTER)?.[0])
    .filter((c): c is string => !!c);
  if (firsts.length === 0) return "?";
  return (firsts.length === 1 ? firsts[0] : firsts[0] + firsts[firsts.length - 1]).toUpperCase();
}

/** "Ana R.": a first name and last initial, for a fan shown in public. */
export function shortName(full: string): string {
  const words = full.trim().split(/\s+/).filter((w) => LETTER.test(w));
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  return `${words[0]} ${words[words.length - 1].match(LETTER)?.[0]?.toUpperCase() ?? ""}.`;
}
