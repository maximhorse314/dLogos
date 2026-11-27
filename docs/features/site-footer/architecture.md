# Site footer

Status: Active. One footer on every page, signed in or out, in two copies of one design: the
App Router's `app/_shared/sections/siteFooter/` (a Server Component, every page with site
chrome) and the Pages tree's `components/footer/` (a client component). The full-screen App
pages (`/nominate`, `/spin`, `/swipe`, `/og`, `/d/[alias]`) wear none.

## Design pillars

- **One footer, everywhere.** In the App, `AppShell` (the `(app)` layout) mounts it once, under every page, identical on all of them; no page mounts its own. In Pages, `AppLayout`, `LandingLayout` and the pages that own their footer mount it (the route list in `AppLayout` keeps those from wearing two).
- **Self-tokened.** It carries the site palette on its own root (light + `:global(.dark)`), so it renders the same under any ancestor, with no bridge wrappers.
- **Closes on the product, not on legal text.** Top to bottom: the statement with a constellation of trending speakers and shows orbiting the wordmark, the Kairon strip of pinned nominations, the link columns and the Art of Dialogos signup, the legal line.
- **Motion only where it is seen.** Every moving part stops off screen, under the pointer, and for reduced motion.
- **App: server markup, code on demand.** Everything is server-rendered except five islands, and the two heavy ones are fetched only when the footer nears the viewport.
- **One copy in the payload.** The footer is serialized once per RSC payload (it was twice on a resumed page until `cachedNavigations` was turned off, 2026-10-20): no `not-found.tsx` that every page carries mounts the shell (page playbook §12), and each strip chip goes into the payload once.

## Core components (App)

| File | Role |
|---|---|
| `SiteFooter.tsx` | Server composition. The strip (`Strip`) and the constellation (`Sky`) await their data inside their own `<Suspense>`, so a cold read never holds the page; the fallbacks keep their space (an empty strip, the still sky). Every link is a `SiteLink` carrying `tracked(...)`. Strip marks go through `getImageProps` at the site's one small-mark width (`MARK_REQUEST_PX`, 64; 128 at 2x), so a face the page also shows is one `/_next/image` request; lazy, picture over initials. A featured pin whose vote count fails to read fails the read (`buildFeaturedNominations` throws): the cached read holds that failure seconds (`nullOnFailure`) and the strip shows the authored list, never "0 votes". `Strip` renders each nomination's chip twice (in and out of the tab order) and hands them to `StripLoop`. |
| `loaders.ts` | Deploy tier (`cacheLife("deploy")`, built once per deploy). `loadFooterNominations`: the featured-nominations service, each face and artwork HEAD-checked at build (`app/_shared/lib/imageLoads.ts`, shared with the persona pages); a dead picture is dropped, so its mark draws the initials and no visitor requests a 404 (one that dies after the deploy is hidden by the document's `ImageFallbacks`); the hand-authored list when the read fails or is empty. `loadSkyPool`: the 30-day trending speakers and shows, each picture at 96px (192 at 2x) through the optimizer. Both read their rows from the App Shell's one-statement bundle (`app/_shared/lib/shellReads.ts`, with the root prefetch's picks; [caching.md](../../playbooks/caching.md) §4). |
| `footerLogic.ts`, `orbit.ts` | Pure: types, links, `withoutNames` (keeps strip names out of the sky, never below the seat count), `shuffled`; the orbit geometry (tested). |
| `islands/FooterEffects.tsx` | Eager, tiny. Tracks footer links (`landing.ctaClicked` + `page`; `BrowsePageEffects` skips the footer so nothing counts twice), back to top, pauses the strip off screen. |
| `islands/StripLoop.tsx` | Lays the server-rendered chips into the marquee: the first set repeats them to at least 8 (wider than a wide screen), the second (`aria-hidden`) lets the translate wrap. The payload carries 2 chips per nomination, the HTML all 16; the same HTML as a server-only strip, so nothing moves on hydration. |
| `islands/LazySky.tsx` → `islands/Riders.tsx` | The sky box with server children (halo, rings, wordmark); `Riders` (the rAF loop and picture swaps, 14 `/_next/image` pictures) is imported once the sky has held the screen for a second (`useSettledAndIdle`, `app/_shared/islands/warmImages.ts`), so a visitor scrolling past spends none of the image budget. |
| `islands/LazyNewsletter.tsx` → `islands/NewsletterForm.tsx` | The server's copy of the fields (`NewsletterFields`) stands in; the form's code is imported when near, or on first focus. It posts to the `subscribeNewsletter` Server Action (`actions.ts`): `guard` (the route's rate limit, the email check) → `callService(subscribe)` (`services/newsletter`, Resend) → `landing.newsletterSubscribed` captured in `effects` (server-side since 2026-10-16, so the no-JS submit counts too). The placeholder posts to the same action, so an early submit still works. |

```mermaid
flowchart TD
  Page["App page / AppShell"] --> SF["SiteFooter (server)"]
  SF --> FX["FooterEffects (eager island)"]
  SF -->|Suspense| Strip["Strip: featured nominations (deploy tier, HEAD-checked)"] --> SL["StripLoop (island)"]
  SF -->|Suspense| Sky["Sky: trending speakers and shows (deploy tier)"]
  Sky --> LS["LazySky"] -->|held on screen 1 s| R["Riders chunk"]
  SF --> LN["LazyNewsletter"] -->|near / focus| NF["NewsletterForm chunk"] --> SA["subscribeNewsletter action"] --> Svc["services/newsletter"]
  API["POST /api/v2/newsletter/subscribe (Pages footers)"] --> Svc
```

## Core components (Pages)

`components/footer/`: `SiteFooter.tsx` (composition, fetches the pinned nominations when near the viewport unless passed), `Constellation.tsx` + `orbit.ts`, `FooterStrip.tsx`, `FooterNewsletter.tsx` (`POST /api/v2/newsletter/subscribe`), `useFooterNominations.ts` (TanStack `siteFooterKeys`, `/api/v2/kols` + `/api/v2/podcasts` 30-day trending, both retired), `footerTrack.ts`.

## Trade-offs

- **Two copies of one design.** The App cannot import `components/**` (app-router-migration.md). They share the route, the service and the analytics contract; the markup and CSS are copies until the Pages tree is dropped.
- **Different pools.** The parked Pages footer read `/api/v2/kols` + `/api/v2/podcasts` (40 each) in the browser, both retired in the sweep's P3 (the parked copy no longer fills its pool); the App reuses the nominate rails (12 per page, two pages) so it adds no read of its own.
- **DOM writes per frame, not React state.** Riders must never remount (keyed by seat).
- **Riders are mouse-only.** Links in an `aria-hidden` layer with `tabIndex -1`; every destination is reachable from the Podcasts and Speakers links.

## Feedback & improvements

- **The footer was in every payload three times (2026-10-14).** The root `not-found.tsx` mounted `AppShell`, and Next serializes a `not-found` boundary into every page below it: the root layout's, and (Turbopack) the first-level route group's too, so `(app)` pages carried two extra shells and `(standalone)` pages two shells they never showed. Unmatched URLs now render `global-not-found.tsx`; the root and `(app)` boundaries render the body only. Numbers per page: the route docs' working notes ([content pages](../../routes/content-pages.md), [polls](../../routes/polls.md), [home](../../routes/home.md), [nomination](../../routes/nomination.md)). Open: the constellation's 27 kB pool (docs/tech-debt.md).

- The App footer was first kept on the older design (nominations inside the newsletter column); replaced by this one on 2026-09-30 so both routers wear the same footer.
- A face over the headline's full stop: the band is two grid columns, so the constellation cannot overlap the words; on phones it gets its own row above them.
- Open: the featured list is `2 + N` reads keyed by handle, and the pool reads full rail rows for 14 pictures — page-rpc-redesign.md §7 (2026-09-30).
