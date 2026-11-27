/**
 * SHARED CONTRACT FILE (app + ops-runner). Zero dependencies by design.
 *
 * An episode <guid> is an identifier, not markup. The only cleaning it may ever
 * receive is unwrapping CDATA, and only when the wrapper encloses the WHOLE
 * value — a guid is frequently a URL, and one that merely CONTAINS the literal
 * text "<![CDATA[" (say, in a query parameter) must survive byte-for-byte.
 *
 * This lives here rather than beside the RSS parser because both sides of the
 * app/worker boundary have to agree on it: the app writes episodes.guid, and
 * the worker joins that column against a third party's copy of the same guid.
 * Two independent normalisers would be a divergence that only shows up as a
 * silently empty join.
 */
const CDATA_WRAPPED = /^<!\[CDATA\[([\s\S]*)\]\]>$/;

export function normalizeEpisodeGuid(raw: string | undefined | null): string {
  if (!raw) return "";
  const match = CDATA_WRAPPED.exec(raw.trim());
  return (match ? match[1] : raw).trim();
}
