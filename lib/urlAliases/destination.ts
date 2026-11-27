// lib/urlAliases/destination.ts
//
// The two pure halves of the `/d/<alias>` redirect, kept OUT of the page file.
//
// A page's module graph ships to the browser even when only `getServerSideProps`
// uses it — Next's transform eliminates the GSSP body, not the module's other
// exports, so they stay out of the page file.

/** The joined shape the alias lookup selects. */
export interface AliasRow {
  entity_type: "podcast" | "speaker" | "nomination";
  disabled: boolean;
  podcast: { slug: string | null } | null;
  profile: { slug: string | null } | null;
}

/**
 * The canonical page for a row, or null when the join could not produce one.
 *
 * DERIVED, NEVER STORED: a path written at create time would rot on the first
 * rename, and surviving a rename is the whole reason to have an alias.
 *
 * A dangling or slug-less ref answers null rather than a path with `undefined`
 * in it: a 404 is a link that is visibly broken, a malformed path is a link that
 * looks like it worked. Every segment goes through `encodeURIComponent`, so a
 * slug carrying `/` or a leading `//` cannot produce an absolute or
 * protocol-relative URL — the open-redirect class is closed by construction.
 */
export function destinationFor(row: AliasRow): string | null {
  const podcastSlug = row.podcast?.slug ?? null;
  const profileSlug = row.profile?.slug ?? null;

  if (row.entity_type === "podcast") {
    return podcastSlug ? `/podcasts/${encodeURIComponent(podcastSlug)}` : null;
  }
  if (row.entity_type === "speaker") {
    return profileSlug ? `/profiles/${encodeURIComponent(profileSlug)}` : null;
  }
  // A person is addressed by their profile slug (every profile has one), never their X handle.
  if (!podcastSlug || !profileSlug) return null;
  return `/podcasts/${encodeURIComponent(podcastSlug)}/guests/${encodeURIComponent(profileSlug)}`;
}

/**
 * Everything the visitor sent except the route's own `alias` segment.
 *
 * A visitor-supplied `?alias=` is DELIBERATELY DROPPED: Next merges route params
 * into `query`, so the route's own segment shadows it and the two are
 * indistinguishable here. Passing it through would forward the alias name to the
 * destination page as a param it never asked for; losing a visitor's own `alias`
 * param is the cheaper mistake, and no destination page reads one.
 */
export function passthroughQuery(query: Record<string, string | string[] | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "alias" || value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else params.append(key, value);
  }
  return params.toString();
}
