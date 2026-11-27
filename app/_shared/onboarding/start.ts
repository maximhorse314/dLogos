/**
 * `/start`, the get-started link: `?name=Brian` greets the fan by name and fills onboarding's
 * first-name field; no name is the default greeting.
 */

const NAME_MAX = 40;
/** Anything but letters (any script), marks, spaces and . ' ’ -. Built at runtime: the `u` flag is past the TS target. */
const NOT_NAME = new RegExp("[^\\p{L}\\p{M} .'’-]", "gu");

/**
 * The link's `?name=`, cleaned for the page: letters in any script, spaces, hyphens, apostrophes and
 * periods, at most 40 characters. Null when nothing is left.
 */
export function cleanStartName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .normalize("NFC")
    .replace(NOT_NAME, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX)
    .trim();
  return cleaned || null;
}

export function startGreeting(name: string | null): string {
  return name ? `Welcome, ${name}!` : "Welcome to dLogos!";
}

/** The first word of the name, for onboarding's first-name field. */
export function firstNameOf(name: string | null): string {
  return name?.split(" ")[0] ?? "";
}
