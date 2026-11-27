/**
 * The house register for anything a fan reads on a card: no em or en dashes, no
 * exclamation marks (german-copy), no wrapping quotes, single spaces. One helper,
 * used where cards are written (research/generate.ts) AND where every card is
 * loaded (components/data.ts), so a card saved before a rule changed still reads
 * right.
 */
export function cleanCopy(text: string, { exclaim = true } = {}): string {
  let out = (text ?? "").replace(/\s*[—–]\s*/g, ", ").replace(/\s+,/g, ",").replace(/\s+/g, " ").trim();
  if (!exclaim) out = out.replace(/!+/g, ".").replace(/\.\.+/g, ".");
  return out.replace(/^["'“‘]+|["'”’]+$/g, "");
}

/**
 * The name to put on a reel. Production display names carry X decorations ("Marc Andreessen 🇺🇸",
 * "Andrew Schulz 👑HEZI", "Volodymyr Zelenskyy / Володимир Зеленський", "Tom Segura AKA Mr. Ladybug"): everything
 * from the first emoji, slash, pipe, spaced dash, "aka" or parenthesis on is dropped. An emoji left in would also break initials, since taking the
 * first character of a flag splits it, and server and browser render the half differently.
 */
export function displayName(name: string): string {
  const cut = (name ?? "").search(/[\uD800-\uDFFF\u2600-\u27BF\uFE0F\u200D]|\s[/|]\s?|\s[-–—]\s|\s+aka\s|\s\(/i);
  const kept = (cut === -1 ? name : name.slice(0, cut)).replace(/\s+/g, " ").trim();
  return kept.length >= 2 ? kept : (name ?? "").trim();
}
