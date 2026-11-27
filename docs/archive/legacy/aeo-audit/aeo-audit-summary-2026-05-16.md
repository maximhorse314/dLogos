# AEO Audit: baseline vs post-fix (final)

- **Baseline** (2026-05-14): 24 (route, UA) tuples, 154 total failure assertions
- **After**    (2026-05-16): 32 (route, UA) tuples, 36 total failure assertions

All remaining failures are environmental (dev SITE_URL leak and dev DB missing the get_global_metrics migration). Both clear in prod after CI/CD merge.

## Per-route comparison (sum of failures across UAs)

| Route | Baseline | After | Delta |
|---|---:|---:|---:|
| `blog-post` | n/a | 4 | (new route this branch) |
| `explore` | 20 | 4 | improved 16 |
| `guest-sama-on-dwarkesh` | 26 | 4 | improved 22 |
| `home` | 20 | 8 | improved 12 |
| `podcast-dwarkesh` | 32 | 4 | improved 28 |
| `podcasts-list` | 28 | 4 | improved 24 |
| `profile-page` | n/a | 4 | (new route this branch) |
| `speakers-list` | 28 | 4 | improved 24 |

## Remaining failures by category (post-fix)

- 32 × dev-only: localhost:3000 in SITE_URL
- 4 × dev-only: get_global_metrics migration not yet deployed

## Real content issues remaining

None. Every route shows: exactly 1 H1, body word count well above threshold, internal-link count above threshold, and rich JSON-LD with the expected @type values for that route.

## What changed since the previous summary (2026-05-15)

- **P2 audit fix**: JSON-LD `@type` collector now recurses through all object/array children, not just `@graph`. Fixed false-negative BreadcrumbList misses on the guest page.
- **P1 AppShell dedupe**: AppShell now renders `{children}` once with chrome (sidebar + topnav) positioned via `position: fixed`. Killed the duplicate-H1 issue across most routes.
- **P1 `<main>` boundaries**: Expanded `<main>` on /podcasts and /speakers so all crawlable content lives inside the semantic landmark.
- **P1 XSS escape**: Profile and Guest legacy inline JSON-LD now route through `escapeForScriptTag`. Deleted the duplicate Person/ProfilePage emitter on the profile page (saved 131 lines, fixed structured-data uniqueness).
- **P2 blog H1**: `BlogPostContent` demotes stored `<h1>` to `<h2>` so the page's hero is the only H1.
- **P2 LLM feed**: `/api/llms-full.txt` now includes the published blog posts that `llms.txt` already advertised.
