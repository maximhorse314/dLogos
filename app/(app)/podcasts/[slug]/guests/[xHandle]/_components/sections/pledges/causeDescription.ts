import { stripMarkdown } from "@/utils/stripMarkdown";

/**
 * The cause's full description for its sheet, as paragraphs. The card shows two clamped lines;
 * the sheet is where the rest is read, so it takes whichever stored description says more and
 * keeps its paragraph breaks (`stripMarkdown` alone folds every newline into one line).
 */
export function causeDescriptionParagraphs(organization: {
  display_description?: string | null;
  long_description?: string | null;
}): string[] {
  const candidates = [organization.long_description, organization.display_description].filter(
    (text): text is string => Boolean(text?.trim()),
  );
  if (!candidates.length) return [];
  const fullest = candidates.reduce((best, text) =>
    stripMarkdown(text).length > stripMarkdown(best).length ? text : best,
  );
  return fullest
    .split(/\n\s*\n/)
    .map((paragraph) => stripMarkdown(paragraph))
    .filter(Boolean);
}
