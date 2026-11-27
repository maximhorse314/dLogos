// The username catch-all: every top-level path that is not one of the routes below is a profile
// address. next.config.js rewrites it to /profiles/<path>; proxy.ts answers a real 404 when no
// profile has that address (docs/routes/profile.md). CommonJS and zero-dep, so next.config.js can
// require it.
//
// ANY new top-level route must be listed here or it is rewritten to /profiles/<path> and 404s
// before its own page runs (a multi-segment dynamic route such as /pledges/<id>/complete is
// matched after this rewrite). `d/` (admin short links) and `c/` (catalyst pages) carry their slash
// so a username merely STARTING with "d" or "c" is unaffected. The retired sitemap-campaigns.xml is listed so it answers a
// real 404, not a profile lookup.
const NOT_PROFILES = [
  "home", "podcasts", "profiles", "auth", "nft-verify", "logo", "api", "admin", "search", "new",
  "faq", "about", "about-us", "learn", "password-login", "metrics", "terms", "privacy", "speakers",
  "organizations", "topics", "explore", "polls", "campaigns", "petitions", "blog", "pitch",
  "one-pager", "saylor-game", "vision$", "vision\\.html$", "sitemap\\.xml", "sitemap-static\\.xml",
  "sitemap-podcasts\\.xml", "sitemap-guests\\.xml", "sitemap-speakers\\.xml", "sitemap-blog\\.xml",
  "sitemap-campaigns\\.xml$", "_", "404", "500", "offline", "prototypes", "podcasters",
  "for-hosts$", "for-guests$", "sponsors$", "for-beneficiaries$", "episodes", "embed", "nominate",
  "notifications", "pledges", "og$", "spin$", "swipe$", "links$", "nominations$", "start$", "d/", "c/",
];

/** The rewrite's `/:username(<pattern>)` pattern: the path minus its leading slash. */
const PROFILE_CATCH_ALL_PATTERN = `(?!${NOT_PROFILES.join("|")}).*`;

const catchAll = new RegExp(`^/(${PROFILE_CATCH_ALL_PATTERN})$`, "i");

/**
 * The profile segment a request path addresses, raw (still percent-encoded): `/<segment>` when the
 * catch-all rewrites it, or `/profiles/<segment>`. Null for any other path, including deeper
 * profile routes (`/profiles/<slug>/edit`). Matched case-insensitively, as Next matches rewrites.
 */
function profileSegmentOf(pathname) {
  const nested = /^\/profiles\/([^/]+)$/i.exec(pathname);
  if (nested) return nested[1];
  const top = /^\/([^/]+)$/.exec(pathname);
  return top && catchAll.test(pathname) ? top[1] : null;
}

module.exports = { PROFILE_CATCH_ALL_PATTERN, profileSegmentOf };
