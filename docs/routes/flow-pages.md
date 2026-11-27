# OAuth callbacks, /password-login, /og, /d/[alias]

_Flow pages (OAuth callbacks, password gate, /og, /d) — App Router_

## Architecture

**Status: Built on the App Router (2026-09-29).** Pages whose URLs are contracts with external
systems — Supabase OAuth `redirectTo`, `proxy.ts`'s password gates, the share-image
screenshot service, admin short links. After the cutover each must answer at exactly the
same path with the same query parameters. In use: every one is a core flow (§2a), not a
browse destination, so no traffic threshold applies.

| App Router path | Pages route | Called by | Files |
|---|---|---|---|
| `/auth/signin-with-google-callback` | `legacy/pages-router/pages/auth/signin-with-google-callback.tsx` | `hooks/useGoogle.ts`, nomination `VoteForm` | `app/(app)/auth/` |
| `/auth/signin-with-x-callback` | `legacy/pages-router/pages/auth/signin-with-x-callback.tsx` | `SignInDialog`, `AuthenticationDialog`, `NominationSignForm`, nomination `VoteForm` | same |
| `/auth/link-x-callback` | `legacy/pages-router/pages/auth/link-x-callback.tsx` | `useTwitter().linkTwitter()` (settings "Connect X") | same |
| `/password-login` | `legacy/pages-router/pages/password-login.tsx` | `SiteWall` (the preview site wall, non-production builds); `proxy.ts` (`/pitch*`, `/vision*` with `?redirect=`) | `app/(app)/password-login/` |
| `/og` | `legacy/pages-router/pages/og.tsx` | retired 2026-10-14 (no caller: share images are drawn by the share-image draw route); kept in `legacy/pages-router/share-images/app/og/` | — |
| `/d/[alias]` | `legacy/pages-router/pages/d/[alias].tsx` | admin-minted short links (`url_aliases`) | `app/(standalone)/d/[alias]/` |

### Design pillars

1. **The URL and query are the contract.** Same paths, same params, same fallbacks; every
   pure rule is a tested function (`og/_lib/params.ts`, `password-login/_lib/gate.ts`,
   `lib/urlAliases/resolveAlias.ts`, `auth/_lib/returnTo.ts`).
2. **Chrome follows production.** The callbacks and the password gate render inside
   `AppLayout` on Pages (nav + footer, measured), so they live in `(app)`. `/og` renders
   bare (`getLayout`) and `/d` renders nothing, so they live in `(standalone)` — a group with
   no layout, only the root `<html>`/`<body>`.
3. **Auth stays in the shared hooks.** The callbacks are client islands that call the same
   `useAuth` (one sign-in Server Action per flow, `app/_shared/auth/actions.ts`) / `useProfile`
   (`/api/v2/profiles`) the Pages callbacks called
   (finalization F15), so the identity cookie and `auth_v1:signup_success` those own are
   unchanged. A resumed vote goes through the shared vote action (`castVoteAction`, surface
   `oauth_resume`, `utils/postPendingNominationSignature.ts`) as the identity cookie's vote; the
   signatures route it used to POST is retired (2026-10-16).
4. **A callback runs once per page load.** Module-level guards (Google, X, and now link-X),
   because `returnTo` is a destructive read.

```mermaid
sequenceDiagram
    participant P as App Router page (VoteForm, SignInDialog, settings)
    participant S as Supabase OAuth
    participant C as /auth/*-callback (client island)
    participant A as sign-in actions · /api/v2/profiles · castVoteAction
    P->>P: localStorage.returnTo (+ pendingNominationSign)
    P->>S: signInWithOAuth(redirectTo=/auth/<callback>)
    S-->>C: redirect with code/session
    C->>A: authenticate / linkTwitter (sets dlogos_user cookie)
    opt pending vote
        C->>A: castVoteAction (postPendingNominationSignature)
    end
    C-->>P: location.replace(returnTo [+ ?auth=x|google])
    P->>P: ?auth= → AppShell's OnboardingLauncher (nominate carries it to its exit)
```

### Reads

| Read | Page | Source | Critical? |
|---|---|---|---|
| podcast by slug + nomination | `/og` | `podcasts` (`id,name,image_url`) + `get_podcast_nomination_votes` (deprecated name; reads `nomination_signatures`) — `_lib/loadGuestShare.ts`, verbatim from Pages | yes (404 on miss) |
| alias row | `/d/[alias]` | `services/shareLinks` (Drizzle): `url_aliases` + `podcasts(slug)` + `profiles(slug,x_handle)` — `lib/urlAliases/resolveAlias.ts`, read once in `proxy.ts` (a hit is its 307, a miss a real 404); the page reads again only when the proxy's read fails | yes (404 on miss) |
| none server-side | callbacks, password gate | client: Supabase session, `profiles` lookup (X); the gate's `verifySitePassword` Server Action | – |

Demo mode: both reads were already covered (`url_aliases` fixture, `get_podcast_nomination_votes`
handler); `coverage.test.ts` green.

### Caching strategy (documented, not built)

| Read | Treatment | Lifetime | Tags |
|---|---|---|---|
| `/og` guest share | never cached: the service screenshots once per card and stores the image; the Pages route sent `no-store` | – | – |
| `/d` alias | cached data candidate keyed by alias | ≤ 60 s (re-pointable) | `alias:{alias}`, invalidated by the hub links route |
| callbacks, gate | nothing to cache | – | – |

### v2 caller spec

| Read | Subject | Fields rendered | v2 family | Reused by |
|---|---|---|---|---|
| Guest share card | `(podcast slug, nominee handle)` | podcast `name,image_url`; nominee `first_name,last_name,image_url`; `votes_count` | `get_nomination_page_core` subset (by slug, not handle — page-rpc-redesign §9) | share-image generate route |
| Alias → destination | `alias` | `entity_type, disabled`, podcast `slug`, profile `slug, x_handle` | plain indexed read (`url_aliases.alias` unique) — no RPC needed | – |

### Writes and analytics

| Action | Chokepoint | Event |
|---|---|---|
| Google sign-in | `GoogleCallback` → `useAuth` | `auth_v1:google_signin_success` (inline, as Pages) + `auth_v1:signup_success` (in `useAuth`) |
| X sign-in | `XCallback` → `useAuth` | `auth_v1:signup_success` (in `useAuth`; the Pages X callback fires nothing of its own) |
| Link X | `LinkXCallback` → `useProfile` | `auth_v1:x_link_success` (inline, as Pages) |
| Resumed vote | `postPendingNominationSignature` | `engage.quickVoteCreated` + Meta Pixel `Lead` (inside the util) |
| Password | `PasswordForm` → `verifySitePassword` (Server Action, sets `site-access`) | none (none on Pages) |

The `auth_v1:*` names are inline literals on both routers: `ANALYTICS_EVENTS` has no `auth` group
(tech-debt: add it and migrate both callers together).

### Copied components (§2c)

| Pages source | App Router copy | Converted |
|---|---|---|
| `legacy/pages-router/pages/auth/signin-with-google-callback.tsx` | `auth/_components/GoogleCallback.tsx` | `next/router` → full navigation (`leaveCallback`) |
| `legacy/pages-router/pages/auth/signin-with-x-callback.tsx` | `auth/_components/XCallback.tsx` | same; inline email form kept |
| `legacy/pages-router/pages/auth/link-x-callback.tsx` | `auth/_components/LinkXCallback.tsx` | same; module guard added |
| the three pending/error screens | `auth/_components/CallbackScreens.tsx` | shared markup |
| `legacy/pages-router/pages/password-login.tsx` | `password-login/page.tsx` (server) + `_components/PasswordForm.tsx` (island) | gate decided on the server |
| `legacy/pages-router/components/share/templates/GuestShareTemplate.tsx` | `og/_components/GuestShareTemplate.tsx` | none (server component as is) |
| `legacy/pages-router/pages/og.tsx` | `og/page.tsx` + `_lib/{params,loadGuestShare}.ts` | `<style jsx global>` → plain `<style>` |
| `legacy/pages-router/pages/d/[alias].tsx` | `d/[alias]/page.tsx` + `lib/urlAliases/resolveAlias.ts` | GSSP redirect → `redirect()`; helpers still `lib/urlAliases/destination` |

No admin tools on any of these pages.

### Deviations from the Pages routes

| Page | Deviation | Why |
|---|---|---|
| callbacks | Leave with `location.replace/assign` (full load), not `router.replace/push` | the `(app)` chrome was rendered signed-out for the callback request; a document load renders the destination's chrome and onboarding launcher with the new identity cookie. Still a replace (Back never lands on a spent callback). |
| callbacks | `?auth=` is adopted by `app/_shared/onboarding/trigger` on the destination, not `AppLayout`'s `OnboardingFlow` | F15 (already built) |
| link-X | Module-level run-once guard | Pages had none: a double effect would PUT twice, double-fire `x_link_success` and spend `returnTo` |
| all flow pages | `robots: noindex, nofollow` (Pages callbacks inherited `index,follow` from `SEOHead`) | nothing on these URLs belongs in search; set explicitly so it survives the cutover's robots flip |
| password gate | `?redirect=` must be a same-origin path, else the gate's default (`/`, `/pitch`, `/vision`) | the Pages page was an open redirect (`?redirect=https://…` left the site after a correct password; verified) |
| password gate | Gate copy/title from the server on the first byte; pitch/vision detection = any `redirect` value starting `/pitch` / `/vision` | Pages was static and corrected after hydration; its raw `asPath` check matched the same set for proxy-encoded URLs |
| `/og` | `MetaPixel` (root layout) skips `/og`; Vercel `<Analytics />` and `<SpeedInsights />` in the root layout still load | the screenshot bot must not count as a PageView; Pages `/og` mounted neither (its `_document` `<Analytics />` never hydrates) |
| `/d` | A hit's 307 is `private, no-store` (the proxy's), not `public, s-maxage=60`; the page's fallback answers carry Next's dynamic `no-store` | an alias is re-pointable; Vercel replaced the Pages hit header with bare `public` anyway, so production behaviour (no CDN caching of the hop) is unchanged. Misses were already `no-store`. |
| `/d` | Location is the destination path | identical |
| `/d` | A miss is decided in `proxy.ts` (status 404, `X-Robots-Tag: noindex`, the site 404's title), not by the page | the page streams the root layout's static shell first, so its own `notFound()` sends 200 (see Working notes) |
| `/d` | A hit (an alias or an event link) is `noindex, nofollow` | the proxy's 307 carries the `/d/:alias` header rule's `X-Robots-Tag`; the page's answers (the event links, the alias fallback) reach a browser as 200 with the redirect in the stream and inherited the root layout's `index, follow` |

### Verification (2026-09-29, dev server, staging data)

- `/og`: Playwright at 1200×630, `/og?…` vs `/og?…`, raw pixel compare: **0 differing bytes**
  for all four tones (casual, thoughtful, rally, hype), an unknown tone, `customText`, `@Handle`
  casing. 404 on both for: unknown nominee, unknown podcast, `podcast_share`, unknown/missing
  template. `X-Robots-Tag: noindex`, `<meta robots noindex>`.
- `/d`: `levin` (speaker), `saylor-x-jre` (nomination, `?ref=abc&alias=zz&t=1&t=2` → `?ref=abc&t=1&t=2`),
  `dwarkesh` (podcast), `%20DWARKESH%20` → 307 to the same target on both; `nope-zz` → 404 on both.
- Callbacks: no params, `?code=garbage`, `?error=access_denied`, `#access_token=bad` → identical
  error screen and text on both routers; screenshots 390/768/1440 match Pages in the page area
  (h2 position identical; footer is the shared `SiteFooter`, so page height differs).
- Password gate: wrong password → "Invalid password"; right password → "Password verified!
  Redirecting...", `site-access=granted`, lands on `?redirect` (`/vision`, `/podcasts?x=1`) or `/`;
  `?redirect=https://example.com/` → `/` (Pages → example.com). Site gate itself not enabled locally.
- Not checked: a real OAuth round trip (needs provider credentials on localhost), the signed-in
  chrome on these pages, a production build.

### Strengths & weaknesses

- **Strength:** every contract rule is a pure, tested function; `/og` needs no client JS.
- **Weakness:** the callbacks are copies of the Pages bodies until the Pages tree retires;
  `GuestShareTemplate` is duplicated and must change in both places (pixel parity).
- **Owed:** `ANALYTICS_EVENTS.auth` group; `/og`'s Vercel analytics pageview and Speed Insights vitals.

## Working notes

_Add page-specific gates, quirks and before/after measurements here._

### The proxy runs only on `/d/<alias>` here (2026-10-21)

The proxy's matcher names `/d/:alias` (and the pitch/vision paths that send visitors to
`/password-login`); no other flow page goes through it ([auth playbook](../features/auth/playbook.md)
"The proxy"). The site-wide preview wall that used to redirect to `/password-login` from the proxy
is now the `SiteWall` island (non-production builds only, once per session, `location.replace`);
the page and `verifySitePassword` are unchanged.

### `/d/<alias>` misses: a real 404 from the proxy (2026-10-15)

With Cache Components the root layout's static shell streams before the page runs, so the page's
`notFound()` sent 200 with an empty `<title>` and `index, follow`
(`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/not-found.md`: "run that check in
proxy"). As for profile addresses (profile.md, "A real 404 in the proxy"), `proxy.ts`
(`missingAlias`) reads the alias first (`lib/urlAliases/resolveAlias.ts` `aliasDestination`, GET/HEAD,
1 s timeout) and rewrites an unknown, disabled or dangling alias to `/404` with status 404 and
`X-Robots-Tag: noindex`. A failed or slow read leaves the request to the page. No memo: an alias is
re-pointable and short links are rare. The events' static short links are skipped. The page's
own `notFound()` (the fallback) is also thrown from `generateMetadata` (one `cache`d read), so it
carries the not-found title and `noindex`. The read waits for `connection()`, as the event links'
reads do: without it, Next's prerender pass at request time cut the read off and logged two
"lookup failed" errors per hit.

Local `next start` → staging: `/d/nope-zz-404`, `/d/NOPE-zz` → 404, `X-Robots-Tag: noindex`,
`<title>Page not found | dLogos</title>`, `noindex` meta, browser, GPTBot and HEAD alike.
`/d/dwarkesh`, `/d/levin`, `/d/saylor-x-jre?ref=abc&alias=zz`, `/d/beyond-tomorrow` unchanged.

A hit was then a 307 only for HTML-limited bots; browsers got 200 and the redirect in the stream.
Since 2026-10-21 the proxy answers hits too (next note).

### `/d/<alias>` hits: the proxy's 307 (2026-10-21)

The proxy computed the destination and threw it away, so a tap cost two functions and the same
read twice (the proxy's, then the page's `lookupAlias`). `proxy.ts` `shortLink` now answers a hit
with the redirect it already has: 307 to `aliasTarget(destination, query)` (`resolveAlias.ts`, the
page's own rule: the visitor's query minus `alias`, repeated keys kept), `Cache-Control: private,
no-store`. A miss is the 404 as before; a failed or timed-out read (1 s) still falls through to the
page, which is unchanged (its own read, `redirect()`, `notFound()`). The event links are not looked
up. For visitors the destination is the same; a browser now gets a real 307 instead of 200 with the
redirect in the stream. Tests: `__tests__/proxyShortLink.test.ts`. Demo (`next start`, strict):
`/d/%20JENSEN-ON-ACQUIRED%20` and HEAD `/d/jensen-on-acquired` → 307 `private, no-store` to
`/podcasts/acquired/guests/jensen-huang-d3a004`; `/d/john-on-joe-rogan-experience?ref=abc&alias=zz&t=1&t=2`
→ 307 to `…/john-carmack-d3a001?ref=abc&t=1&t=2` (`mocks/demo/fixtures/shortLinks.ts`); `/d/nope-zz-404`,
`/d/%20%20` → 404 `noindex`, "Page not found"; `/d/beyond-tomorrow` unchanged. The cold server's first
read passed the 1 s timeout and fell through to the page (200 + streamed redirect), as designed.

### The event short links and a 60 s memo: the proxy (2026-10-22)

`/d/beyond-tomorrow` and `/d/beyond-tomorrow-debate` were the page function (blocking, `instant =
false`): 200 with the redirect in the stream for a browser, a 307 only for HTML-limited bots.
`proxy.ts` `shortLink` now answers them like the alias links: the event's show is read on the proxy's
client (`getPodcastGate`, `services/podcasts`), its slugs in order, production's first, so production
pays one read; the decision is `lib/urlAliases/eventDestination.ts`, shared with the pages
(`d/_lib/eventShortLink.ts`, now the fallback when the proxy's read fails or passes 1 s). A hit is a
307 to the event's form (`private, no-store`, no query, as the page's `redirect()`), a miss the
`/404` rewrite with status 404. The matcher is unchanged (`/d/:alias` already matched them).

Every short link's answer (alias or event, keyed by the path) is now kept per proxy instance: a hit
60 s, a miss 10 s, at most 1,000 paths; a failed read is never kept. A re-pointed or disabled alias
shows within the minute on an instance that answered it; a new alias within 10 s. The query is the
visitor's own on every answer, never kept. Why: the 307 still cost ~0.68 s from Asia, the read and
its connection in iad1 (round 6 measure, est. 200–400 ms per repeat tap on a warm instance). Tests:
`__tests__/proxyShortLink.test.ts` (events: the first slug, the fallback slug, none, a failed read;
the memo: 60 s hit, 10 s miss, a failed read not kept).

### `/d` robots: one tag per answer (2026-10-15)

A hit inherited the root layout's `index, follow` (browsers get 200 + the streamed redirect), so the
alias page's `generateMetadata` and both event links now return `SHORT_LINK_METADATA`
(`d/_lib/shortLinkMetadata.ts`, `noindex, nofollow`). A miss carried two robots tags, and so did
every site 404: Next writes `<meta name="robots" content="noindex">` itself for a 404 response
(`NonIndex` in `next/dist/server/app-render/app-render.js`) and `global-not-found.tsx` added
`noindex, nofollow` from `NOT_FOUND_METADATA`. `global-not-found.tsx` now sets `robots: null`, so
Next's tag is the only one (the response's `X-Robots-Tag: noindex` stays). The nested
`not-found.tsx` files keep theirs: a browser's soft 404 there answers 200, where Next's own tag is
not guaranteed. Test: `d/__tests__/shortLinkRobots.test.ts`.

### /og on Drizzle (PR 16)

`loadGuestShare` → `getGuestShareSubject` (`legacy/pages-router/share-images/services/podcastNominations/guestShare.ts`: the show by slug and the top
nomination, two parallel statements; every signature counts, private ones included, so a nominee with only
private votes renders).
Retired since 2026-10-14; the copy in `legacy/pages-router/share-images/` counts the same way.

## Tech debt

_None recorded._
