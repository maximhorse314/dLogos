/**
 * Markdown syntax out of stored plain text, keeping the words.
 *
 * Organization descriptions are stored text, and some were written by an LLM research
 * prompt that answers in markdown, so a cause card rendered them as
 * "The **Center for AI Safety** ...". This is for text shown AS plain text: it does not
 * render markdown, it drops the syntax. Underscores and asterisks inside a word
 * ("snake_case", "5*3") are left alone; only markers that open or close a run are removed.
 */
export function stripMarkdown(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1") // [text](url) and ![alt](src) -> text
    .replace(/`([^`]*)`/g, "$1") // `code`
    .replace(/^\s{0,3}#{1,6}\s+/gm, "") // headings
    .replace(/^\s{0,3}>\s?/gm, "") // block quotes
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "") // list markers
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2") // **bold** / __bold__
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "$1") // ~~strike~~
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?![\w*])/g, "$1$2") // *em*, not 5*3*2
    .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, "$1$2") // _em_, not snake_case
    .replace(/\s+/g, " ")
    .trim();
}
