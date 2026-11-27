/**
 * Up to two initials from a display name.
 *
 * Array.from, not charAt/[0]: charAt takes a UTF-16 code UNIT, so a name
 * beginning outside the BMP (an emoji, or any astral script) renders as a
 * replacement glyph. Real data here includes "Kording Lab 🦖".
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0] ?? "")[0] ?? "";
  const last = words.length > 1 ? Array.from(words[words.length - 1] ?? "")[0] ?? "" : "";
  return (first + last).toUpperCase();
}
