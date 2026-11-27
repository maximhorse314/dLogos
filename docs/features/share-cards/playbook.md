# Playbook: share images

The rulebook for generating share images and previewing them. How it is built:
[architecture.md](architecture.md). Debt: [tech-debt.md](tech-debt.md).

## Rules

| Rule | How |
|---|---|
| **Server only** | Every share image (og:image, auto card, feature card) is generated and uploaded on the server, from database facts: `services/shareCards` resolves and says what is due (it fires nothing; callers hand due draws to the draw route through `app/_shared/share/draws.ts`, off the response path), and `POST /api/v2/share-images/draw` (the one function with `@napi-rs/canvas` and the fonts) draws and uploads. Clients pass identities only: slugs, a fan's profile slug, the moment's seconds, the poll slug. Never content. Guarded by `app/_shared/__tests__/shareImagesIdentityOnly.test.ts`. |
| **One registry** | Every image is an entry in `lib/share-templates/registry.ts` (`SHARE_IMAGES`): its template (in its feature folder under `lib/share-templates/`), its fact builder (`builders.ts`), size, alt text, refresh policy, triggers, and themes (`dark`). Adding an image means adding an entry; nothing outside the registry is drawn, stored, offered or read from `?t=`. The one exception: the 9 custom upload slots per page (`c1..c9`, nomination only). |
| **Light-only cards** | The episode moment and the poll card are light only (`dark: false`) until they are redesigned; no surface shows a theme toggle for them. |
| **Deterministic addresses** | The same inputs always give the same address: `share/<page>/<slug folder>/<token>.jpg` (`shareImagePath`; the hub composer's cards `share/hub/composer/<page>/<slugs>/<entry>.<theme>.jpg`). Slugs first, because page URLs use them (an episode is its podcast's slug plus its own); a stable id only where an entity has no stable slug; never a random part or a content digest. A fan's card is keyed by their profile slug (`fp-<slug>`). Regenerating overwrites in place. |
| **Cache** | Uploaded with `cacheControl: 300` (`SHARE_IMAGE_CACHE_SECONDS`): the same five minutes as the page tiers that name the image (`cacheLife` entity/content). A live card (`refresh: { maxAgeSeconds }`, 10 min for the nomination cards, 1 day for podcast/speaker) is redrawn when next asked for once its `Last-Modified` is older; it is served as it is meanwhile. |
| **Fan cards are the owner's** | An `ownerOnly` entry resolves only when its fan slug is the signed-in viewer's profile slug. The og chain serves an existing fan card but never asks for one. |
| **Every primary photo, or no card** | Each template classifies its photo slots in `PHOTO_SLOTS` (`lib/share-templates/render.ts`; a template without a row does not compile). A **primary** photo (the guest or speaker photo, the podcast artwork, the episode art, a cause's logo) that is gone, not an image or still failing after the retries throws in `renderCardJpeg`: nothing is uploaded, `generate.ts` logs the URL and reason, and the og:image falls back. A **secondary** avatar (a fan, voter, backer or asker) that fails is drawn as the template's initials placeholder, the card is stored, and the draw logs `dead avatar, drew initials: <slug> <url> (reason)`. The server loader (`services/shareCards/draw/render.ts` `loadImageResult`) fetches each photo from its absolute URL (browser UA, 15 s timeout, redirects followed) and converts what Skia cannot decode safely (AVIF, SVG, TIFF) with sharp. `loadCandidateImages` asks only for the photos its template draws, so a photo a card leaves out can never block it. A stored `http://` photo is asked for over https (`shared/resolve.ts`). |
| **Every font, in its own face** | The draw route registers each static Author face as its own family (`AuthorShare400` … `AuthorShare700`), plus the variable face and Archivo Black; `shareFont` rewrites every font string a template sets. A new face or family is registered there, added to `RUNTIME_PUBLIC_FILES`, and covered by `renderFont.test.ts`. |

## When generation is triggered

Only on these, never on opening a page, a sheet or a panel:

1. Page SSR, for the og:image: the page default and the admin's SEO default, every request (`ShareImageGate`, page-scope entries only), and the og chain (`loadOgImage`; the catalyst page asks for its catalyst's card this way).
2. A vote, on the server (the vote actions' effects: `afterNewVote` → `drawVoteShareImages`).
3. Spin/Swipe: the deck's opening card as soon as the spin lands or the card is approved (`warmSpinShareCard`).
4. The rally deck's "next image" tap (the carousel reaching that slide).
5. Any carousel reaching a slide whose image is missing (`ShareImageCarousel`).
6. The Admin Hub's Generate / Regenerate (and a share-overrides save, which redraws the page's stored images).

## How fire and forget works

1. The Server Action (`shareImageAction`; the hub's `regenerateShareImageAction`) resolves the image's URL with `services/shareCards` `requestShareImages`, returns it, and fires the due draw in its effects (`after(() => drawDue(...))`).
2. The browser polls the public storage URL with HEAD on the backoff schedule (`waitForShareImage` in `lib/share-templates/probe.ts`: first probe at 2 s, then doubling, capped near a minute; `?probe=` busts caches; abort on unmount).
3. After a regenerate (the same address), it passes `since: firedAt` and accepts the object only when its `Last-Modified` is at or after it.
4. The skeleton stays until the image loads. At the cap the slide keeps its skeleton and a tap retries.
5. Server-side checks HEAD the same URL (`statShareImage`: existence and age).

## The one carousel

Every surface that shows finished cards (the nomination page's "Share this nomination", the podcast
and speaker share sections, the share dialogs, the rally deck, Spin/Swipe, the episode moment) uses
`app/_shared/share/ShareImageCarousel.tsx`. A slide is `{ key, request | src, alt, filename? }`; its
address comes from the registry, so the browser builds it from slugs. `onShown` reports the slide on
screen and whether its image exists: a link carries the slide's `?t=` (`ShownSlide.token`) only then,
else the plain link. `themed` adds the fan's light/dark pick for entries with a dark twin.
`useCardTheme` reads the pick (sessionStorage) and the site theme (next-themes, from localStorage)
only after hydration, so the server and hydration render light and the stored theme lands on the
next render: no mismatch on the toggle's label or the slide's address (`cardThemeHydration.test.tsx`).

## Browser canvas

Used only for live editing previews, from the same template code (`lib/share-templates/render.ts`),
and it never uploads: the Admin Hub's gallery tiles and composer preview (`CandidateCanvas`), and
Spin/Swipe's "Your comment" card while the words are the fan's own (the carousel's `preview` slide).
The allowed importers are `PREVIEW_MODULES` in `app/_shared/__tests__/shareImagesBoundary.test.ts`.

## Add a share image

1. A template in its feature folder (`lib/share-templates/<feature>/draw-*.ts`, 1200×630), its kind
   in `shared/types.ts`, its `DRAW` row and its `loadCandidateImages` case in `render.ts` (exactly the photos it draws), its `availability` case. A
   `public/` file it reads goes in `RUNTIME_PUBLIC_FILES` (`next.config.js`).
2. A `SHARE_IMAGES` entry: page, template, label, alt, role, scope, a two-letter code unique on its
   page (not for `preview`), `dark`, `refresh` (`"never"` unless it states live counts), triggers.
3. Its `BUILD` entry (the compiler asks for it); a new fact the server reads goes in
   `services/shareCards/draw/facts.ts`, `boards.ts` or `resolve.ts`, from the database through a
   service (never our own `/api/v2/*` over HTTP).
4. Show it through `ShareImageCarousel` with a request of identities only; fire nothing on open.
5. Run `drawEveryEntry.test.ts`, the registry, boundary and identity tests, and check the draw route
   is still the only `.nft.json` with the canvas addon after `next build`.

## Checks (build-enforced)

| Test | Pins |
|---|---|
| `app/_shared/__tests__/shareImagesIdentityOnly.test.ts` | requests, draw jobs and the server's fact builder take identities only (types); the draw route refuses facts; only the draw route builds a card's data on the server |
| `app/_shared/__tests__/shareImagesBoundary.test.ts` | only the draw route imports the native renderer; only `PREVIEW_MODULES` import the browser renderer; no browser upload; `lib/canvas-share` is gone |
| `lib/share-templates/__tests__/shareImageRegistry.test.ts` | every entry builds its template; codes unique; tokens round-trip; deterministic keys; the cache value; the og chain |
| `services/__tests__/shareCards/drawEveryEntry.test.ts` | every entry draws on `@napi-rs/canvas` in each theme it has, from real fixture photos (`fixtures/`: JPEG, PNG, WebP, AVIF, TIFF, SVG) in every photo slot; each photo the card asks for is visible (swapping it changes the card, and the region has the photo's detail, never an empty frame); every fact photo is drawn on some card; every photo is asked for in a slot its template classifies (`PHOTO_SLOTS`), each classified slot on some card; every font set is registered |
| `services/__tests__/shareCards/render.test.ts`, `renderFont.test.ts` | the loader (absolute URL, redirects, timeout, formats, gone vs failed); no card with a missing primary photo; each Author weight draws its own face pixel for pixel |
| `services/__tests__/shareCards/deadPhotos.test.ts` | through the real generator: a dead guest photo or show artwork uploads nothing; a dead voter avatar stores the card with that slot drawn exactly as a voter with no photo, and logs the slug and link |
| `lib/share-templates/__tests__/probe.test.ts`, `app/_shared/share/__tests__/ShareImageCarousel.test.tsx` | the backoff schedule and `since`; the carousel's load, ask-once, poll, cap and retry |

## Traps

- The draw route calls itself over HTTP: on a protected preview set `VERCEL_AUTOMATION_BYPASS_SECRET`.
- `resolvePage` and the og chain read Postgres through Drizzle; demo mode (no storage) returns the fallbacks quietly.
- `services/shareCards` imports no `next/*`: what needs the request (the work-unit store, `after()`,
  the signed POST) is `app/_shared/share/draws.ts`. A module a client test reaches (the hub's
  actions) imports `draws` lazily, since it loads `next/server`.
- No draw is fired while building (`fireDraws` skips `NEXT_PHASE=phase-production-build`): the
  deployment being built is not live.
- No draw is fired inside any prerender (`fireDraws` reads Next's work-unit store and skips every
  `prerender*` type): Next never sends a no-store fetch there and rejects it when the prerender ends
  (`HANGING_PROMISE_REJECTION`, logged as `[opsRunner] background task failed`). That covers a
  revalidation and the runtime prerender Next runs after a render, whose `generateMetadata` asks for
  the og chain's missing images (`loadOgImage`); the request render of the same page asks instead. Where the
  metadata is in the saved shell (podcast, speaker), that is only an unsaved slug's first visit, so
  `ShareImageGate` (after `connection()`, every request) asks for the page default and its SEO default.
  `after()` is no way out: its callback keeps the prerender's store.
- One ask per image per instance while it is drawn: `fireDraws` skips a job whose `drawJobKey` it
  posted in the last `DRAW_IN_FLIGHT_MS` (60 s, the draw route's `maxDuration`); a forced job always
  goes, and a failed ask frees its keys. The draw route shares concurrent draws of one key
  (`drawOnce`). Neither spans instances: two instances can still draw one image at once, harmless
  (the same bytes at the same address).
- A content change that is not an override save (a new photo, a title) reaches a `"never"` card only
  through the hub's Regenerate (tech-debt.md).
