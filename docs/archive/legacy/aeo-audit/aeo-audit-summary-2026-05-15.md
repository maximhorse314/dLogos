# AEO Audit: baseline vs post-fix

- **Baseline** (2026-05-14): 24 (route, UA) tuples, 154 total failure assertions
- **After**    (2026-05-15): 32 (route, UA) tuples, 76 total failure assertions

## Per-route comparison (sum of failures across UAs)

| Route | Baseline | After | Delta |
|---|---:|---:|---:|
| `blog-post` | — | 8 | n/a |
| `explore` | 20 | 8 | improved -12 |
| `guest-sama-on-dwarkesh` | 26 | 12 | improved -14 |
| `home` | 20 | 12 | improved -8 |
| `podcast-dwarkesh` | 32 | 4 | improved -28 |
| `podcasts-list` | 28 | 12 | improved -16 |
| `profile-page` | — | 8 | n/a |
| `speakers-list` | 28 | 12 | improved -16 |

## Remaining failures by category (post-fix)

- 32 x localhost:3000 in dev SITE_URL (Phase 7.2 guard fires in prod only)
- 24 x duplicate H1 (AppShell mobile/desktop dual-render — separate task)
- 12 x internalLinks below threshold
- 4 x zero counters (get_global_metrics migration not yet deployed to dev DB)
- 4 x missing JSON-LD type

## What changed

Phase 0 added the audit harness itself (Task 0.3) and the typed JSON-LD builders (Task 0.4).
Phase 0.5 canonicalized profile URLs to `/profiles/:username` everywhere (helper, sweep of 10 callsites, audit regex tightened, JSON-LD builders updated, canonical link tag pinned).
Phase 1 added `CollectionPage + ItemList` JSON-LD on `/podcasts`.
Phase 2 SSR'd top nominees on `/podcasts/[slug]` and populated the JSON-LD ItemList (was empty).
Phase 2.5 (headline fix) deleted the `GuestBotPage` fork — Googlebot now sees the same 743-word body as users (was 131 words / 0 H1).
Phase 3 SSR'd `/speakers` (trending speakers + grid + hottest nominations + `CollectionPage` JSON-LD).
Phase 4 added `BlogPosting + BreadcrumbList` JSON-LD on `/blog/[slug]` plus a per-post sitemap.
Phase 5 added `ProfilePage + Person` JSON-LD on `/profiles/[username]` plus noscript nomination fallback.
Phase 6 SSR'd `/` and `/explore` with differentiated copy + real counters (`get_global_metrics` migration) + JSON-LD.
Phase 7 added speakable selectors, prod SITE_URL guard, llms.txt + llms-full.txt feeds.
Phase 7.5 collapsed the duplicate H1 on `/podcasts/[slug]` via an `AppShellViewport` context.

## Known remaining gaps (out of scope, deferred)

- AppShell renders `{children}` twice (desktop + mobile wrappers) -> duplicate H1 on every route -> spawned as a separate task
- `pages/profiles/[username].tsx` renders `<ProfileSEOHead>` in both loading and loaded branches -> duplicate canonical/title/og: tags -> spawned as a separate task
- Non-JSX root profile URLs (`router.push(`/${username}`)`, object-literal hrefs) bypass the canonical sweep -> spawned as a separate task
- `get_global_metrics()` RPC committed in `supabase/migrations/` but not yet deployed to dev DB -> counters show 0 in dev (will populate in prod after CI/CD merge to main)
- `NEXT_PUBLIC_SITE_URL` is `http://localhost:3000` in dev -> leaks into JSON-LD `@id` and canonical URLs -> only valid in prod with the env set correctly (Phase 7.2 guard fires server-boot in prod if missing)
