const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Drops lone UTF-16 surrogates. A name starting with an emoji sliced with
 * `[0]`/`charAt(0)` leaves half a surrogate pair; the HTML encoder turns that
 * into U+FFFD while the RSC payload keeps it, and React reports a hydration
 * mismatch. Every initials string rendered on the page goes through this.
 */
export function wellFormed(text: string): string {
  return text.replace(LONE_SURROGATE, "");
}
