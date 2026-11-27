# Share images

**Status: Active** (rebuilt 2026-10-14). One registry lists every share image of every page; the
server is the only thing that generates and stores them, from database facts; every surface shows
finished cards in one image carousel; the browser draws on a canvas only for live editing previews,
from the same template code. How-to: [playbook.md](playbook.md). Debt: [tech-debt.md](tech-debt.md).

## Design pillars

1. **One registry.** `lib/share-templates/registry.ts` lists each image as an entry: page, template,
   tone, role (`og` · `link` · `preview`), scope (`page` · `fan` · `param`), `?t=` code, dark twin,
   refresh, size, alt text, triggers. The generator, the og:image chain, the
   actions, the Admin Hub and the client previews all read it. Custom uploads (9 slots, nomination
   only) stay outside it.
2. **One way to generate, one way to show.** The server draws on `@napi-rs/canvas` through
   `drawCandidate(DRAW[template])` over `buildShareImage(entry, facts)`, the facts read from the
   database; clients send identities only. Finished cards are shown as plain images in one carousel
   (`ShareImageCarousel`). The browser `<canvas>` (same template code) draws only live editing
   previews: the hub's gallery and composer, Spin/Swipe's "Your comment". No HTML-drawn cards, no
   `html-to-image`, no `@vercel/og`, no browser upload.
3. **Fire and forget, on a trigger.** Nothing waits for a draw. SSR, a vote, Spin/Swipe landing a
   pairing, a carousel reaching a missing slide and the hub's Regenerate ask the server; opening a
   page or a panel never does. The browser polls the storage URL (HEAD, exponential backoff; after a
   redraw `since` the request, from `Last-Modified`) with a skeleton until the image loads.
4. **Deterministic slug addresses.** `share/<page>/<slug folder>/<token>.jpg`: the same inputs give
   the same address, a redraw overwrites it, and a five-minute cache matches the page tiers. A live
   card is redrawn when next asked for once older than its refresh.
5. **The native addon in one function.** Only `POST /api/v2/share-images/draw` imports the renderer;
   it alone carries `@napi-rs/canvas` and the ten `public/` files it draws with.

## Core components

| Concern | Files |
|---|---|
| Registry, tokens, keys, og chain steps | `lib/share-templates/registry.ts` |
| Fact builders | `lib/share-templates/builders.ts` |
| Templates | `lib/share-templates/{nomination,podcast,speaker,episode,poll,pledge,boost}/draw-*.ts`, primitives `shared/` (types, palette, layout, copy, availability, CTA layering, draw primitives) |
| Draw table + browser renderer | `lib/share-templates/render.ts` (`DRAW`, `loadCandidateImages`, `renderCandidate`) |
| Storage polling | `lib/share-templates/probe.ts` (`waitForShareImage`, `probeShareImage`, `statShareImage`) |
| The one carousel | `app/_shared/share/ShareImageCarousel.tsx` (slides from the registry's deterministic URLs; ask once, poll, skeleton, tap to retry; `preview` slides for live editing) |
| Fan surfaces | rally deck `app/(standalone)/nominate/_components/islands/RallyStep.tsx` + `lib/nominate/{shareCard,backerShare}.ts`; Spin/Swipe `app/_shared/sections/play/spin/{useSpinShareCard.ts,ShareDeck.tsx}`; share sheets `app/_shared/share/{ShareImagePreview,RallyStep,RallyShareDialog,ContextShareDialog}.tsx`; "Share this nomination" `.../guests/[xHandle]/_components/islands/NominationShareCarousel.tsx`; onboarding deck `app/_shared/onboarding/SuggestionDeck.tsx`; moment popover `app/_shared/sections/episode/islands/MomentPopover.tsx`; podcast/speaker `app/_shared/sections/share/PageShareCards.tsx` |
| The service (no canvas, framework-free) | `services/shareCards/`: `request.ts` (`requestShareImages(db, { requests, viewerProfileId })` → each image's address; `dueDraws(images, { force })` → the draws due; `voteShareImageRequests`, `storedShareImageRequestsByIds`, `composerCard`), `resolve.ts` (`resolvePage`: one statement per page kind, the site CTA config a column of it; the nomination, podcast and profile pages read the same columns inside their entity statements), `og.ts` (`resolveOgImage(db, { ref, … })`), `keys.ts`, `boards.ts` (a show's board, a person's shows and momentum, over `services/nominations`' lists), `hubFacts.ts` (the hub gallery's nomination facts and extras), `overrides.ts` (a page's `share_overrides`: `savePodcastShareOverrides`, `saveSpeakerShareOverrides`, `saveNominationShareOverrides` over one core, `readShareOverrides`), `customTemplates.ts` (the custom slots) |
| Firing draws (the side effect) | `app/_shared/share/draws.ts`: `fireDraws(jobs)` (signed POST to the draw route; skips demo mode, the build and any prerender; once per image per instance while in flight), `drawDue`, `drawLater(requests)` (after the response), `drawVoteShareImages(pair)`, `redrawStoredShareImages(ids)`. Callers run them in `after()` or a vote's effects; the service never fires anything |
| Generate (canvas) | `services/shareCards/draw/{generate,facts,render}.ts`, route `app/api/v2/share-images/draw/route.ts` (`guardRequest` behind the signed key, `callService(drawShareImages)` in `after()`) |
| Triggers | `app/_shared/share/ShareImageGate.tsx` (SSR, `drawLater`), `app/_shared/votes/effects.ts` (`afterNewVote` → `drawVoteShareImages`, a new vote), `app/_shared/share/shareImageActions.ts` (`shareImageAction`: a missing slide, Spin/Swipe's `warmSpinShareCard`; the hub's `regenerateShareImageAction`, `composeShareCardAction`), `app/_shared/share/ogImage.ts` (metadata; the chain's missing images fired in `after()`), the hub's share-overrides save and link changes (`redrawStoredShareImages`) |
| Tracing | `next.config.js` `RUNTIME_PUBLIC_FILES` → `outputFileTracingIncludes` for the draw route |
| Site-wide CTA | `schemas/shareCardCta.ts`, `services/appConfig/shareCardCta.ts` (`getShareCardCta(db)`, the one config reader, X7), `lib/share-templates/shared/ctaConfig.ts` (layering), `ctaFetch.ts` (the browser previews' read through `loadShareCardCta`, `app/_shared/share/shareTemplatesAction.ts`), editor `components/admin/shareCards/{CtaRail,useCtaDraft,useShareCardCta}` |
| Custom slots | `custom_share_templates`, `services/shareCards/customTemplates.ts` (find, list, upsert, delete, `setCarouselPositions` in one transaction, `listNominationShareTemplates` by profile id or slug), `lib/share-templates/heroCarousel.ts`; the rally deck reads them through `loadNominationShareSlides` (`app/_shared/share/shareTemplatesAction.ts`); the hub's uploads go direct to storage (P8, `services/admin/hub/cards.ts`) |
| Hub gallery facts | `app/_shared/admin/shareFactsActions.ts` (`auth: "hub"`) over `services/shareCards/{boards,hubFacts}.ts`; the browser side is `lib/share-templates/data/liveData.ts` |
| Admin Hub | `components/admin/hub/sections/{SeoImagesPanel,ShareCardsSection}.tsx`, `storedCards.ts`, `candidateFamilies.ts`: SEO tiles and the default picker from the page's `role: "og"` entries (`seoDefaultChoices`), one theme at a time, at addresses built from the page's slugs and checked once (a missing one shows "Not made yet" with Generate; opening draws nothing); Generate / Regenerate and the Links panel fire `regenerateShareImageAction` and wait `since` the request; a composer card is drawn by `composeShareCardAction` at its composer address; the gallery is the registry's page entries built by `buildShareImage`, drawn in the browser (`CandidateCanvas`) |

```mermaid
flowchart LR
  REG["registry.ts<br/>SHARE_IMAGES · SHARE_PAGES"] --> BLD["builders.ts<br/>BUILD[entry]"]
  BLD --> DRAW["render.ts<br/>DRAW[template]"]
  GATE["ShareImageGate (SSR)"] --> RES
  VOTE["vote effects"] --> RES
  ACT["actions (carousel, Spin/Swipe, hub)"] --> RES["services/shareCards<br/>resolve: page (slugs), URL · dueDraws"]
  META["generateMetadata<br/>loadOgImage"] --> OG["resolveOgImage<br/>steps + HEAD"] --> RES
  RES --> FIRE["app/_shared/share/draws.ts<br/>fireDraws, in after()"]
  FIRE -- "due only, fire and forget" --> ROUTE["POST /api/v2/share-images/draw<br/>(the only function with the addon)"]
  ROUTE --> GEN["draw/generate<br/>DB facts → BUILD → DRAW → JPEG"] -- "slug key, overwrite, 5-min cache" --> ST[("seo-images")]
  UI["browser: ShareImageCarousel<br/>img at the slug URL · skeleton<br/>missing → action once → waitForShareImage<br/>cap → tap retries"] -- "identities" --> ACT
  UI -. "GET / HEAD ?probe=" .-> ST
  DRAW --> PREV["live editing previews only<br/>renderCandidate"]
  DRAW --> GEN
```

## The pages and their images

| Page | og:image chain (`ogImageSteps` → fallbacks) | `?t=` | SSR / vote ask for |
|---|---|---|---|
| Nomination | `?t=` → SEO default (og entry or slot) → hero slot 1 → `nomination.default` → photo → logo | registry tokens, `c1..c9` | `nomination.default` (+ the show's and speaker's defaults) |
| Podcast | SEO default → `podcast.default` → artwork → logo | none | `podcast.default` and its SEO default, every request |
| Profile (speaker view) | SEO default → `speaker.default` → photo → logo; a fan's profile: photo → logo | none | `speaker.default` and its SEO default, every request (speakers only, enforced on the server) |
| Episode | `?t=<seconds>` → `episode.moment` → artwork → logo | seconds | the moment, on its first crawl or share |
| Poll | `poll.default` → subject image → logo | none | `poll.default` on its first crawl |
| Catalyst (`/c/<handle>`) | its lead nomination's chain from `?t=ck-<their profile slug>` → `nomination.default` → their photo → logo | none (the page builds the token) | `nomination.catalyst-card` on render (its og chain); refreshed after 10 min |

`?t=` grammar: a two-letter code, `d` for the dark twin, `-<profile slug>` for a fan card
(`gd`, `ghd`, `fp-maya-chen-3f2a1b`). Anything else falls back to the page default. A live card past
its refresh is served as it is while the server redraws it at the same address.

## Templates

- **The vote card** (`nomination/draw-nomination.ts`): the nomination default in five tones
  (`gd..gh`); framed warm card, the pair, the count chip, a two-line headline, a pill CTA.
- **The posters** (`nomination/draw-nomination-print.ts`): invitation, generic (the hub's pitch),
  rally poster, first movers, to the host, next rung, voters; one masthead lockup.
- **The pledge cards** (`pledge/draw-pledge-card.ts`): cause (with and without the amount), figure,
  pair, on the 2026-10 pledge designs (cream and a drawn dark field, the share link bottom-right,
  no button, "for {Guest} on {Show}" as the caption, `pledgeCaption`); each has a dark twin, which
  the fan's light/dark switch in the rally deck asks for; strings in `pledge/pledgeCopy.ts`, policed
  by `lib/pledging/__tests__/copyRegister.test.ts`. A private backer is never named.
- **The fan cards**: voter (`nomination/draw-voter-card.ts`, Archivo Black headline), boost
  (`boost/draw-backer-card.ts`, also the gallery's personal pledge card), comment (the voices card).
- **The catalyst card** (`nomination/draw-catalyst-card.ts`, `nomination.catalyst-card`): the catalyst page's
  foil-edged card on its dark stage (no light twin), the catalyst, their own post, the pair and the live count, their
  page printed in the corner. A `param` entry on the nomination page: one per catalyst, keyed by their profile slug
  (`ck-<slug>`), its facts read from their catalyst row (`services/catalysts` `loadCatalystCard`). Replaced the
  page's `next/og` route (2026-10-15, kept unbuilt in `legacy/pages-router/share-images/app/c/`).
- **The episode moment** (`episode/draw-episode-moment.ts`) and **the poll card**
  (`poll/draw-poll.ts`): canvas ports of the former HTML cards; one design each.
- **Podcast and speaker** families (`podcast/`, `speaker/`): the default is stored (the share
  section's carousel shows it, light and dark); the others are hub previews (gallery, composer).
  A show's cards print the show's own page (`dlogos.xyz/podcasts/<slug>`), not its /d/ alias
  (`services/shareCards/resolve.ts`), and a show with an empty board prints no facts line.

**The CTA** is configured once for the site (`app_configs.share_card_cta`: defaults plus one layer
per template) and layered per field: the page's own override → the template → the defaults → the
family's design (`layerCta`). A save reaches a stored card when it is next redrawn (its refresh, or
the hub's Regenerate).

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| A dedicated draw route called over HTTP | The native addon (27 MB) and fonts ship in one function instead of every page and the vote route (measured: 54 functions → 1; a page function 37–39 MB → 7–9 MB) | One internal hop per batch of missing images; protected previews need the bypass secret |
| Deterministic slug keys, overwritten in place | One object per image (no duplicates, no wasted quota); the browser builds the URL itself; regeneration is idempotent | A change a `"never"` card states (a photo, a title) reaches it only on the hub's Regenerate or an override save; a five-minute cache instead of a year |
| Refresh by `Last-Modified` age | No timer, no sweep: a live card is redrawn when next asked for | Counts drawn on a card are as fresh as its window (10 min nomination, 1 day podcast/speaker) |
| HEAD checks in the og chain | Crawlers get an existing image or the page photo, never a 404 card | A HEAD or two per page per cache lifetime (`"use cache"`, entity tier); an answer after a failed read or a HEAD that could not tell (`failed`) is held for seconds |
| Browser polls storage, not an action | No server load while waiting; storage answers 200/400 reliably | A redrawn image is shown with a fire-time `?v=` in the hub (the browser holds the old bytes for that URL) |
| One plain image carousel | One component, one behaviour on every surface | Podcast/speaker sections show only the stored default (light, dark), not the canvas families |

## Strengths and weaknesses

**Strengths.** One list, typed end to end (a template without a draw function, or an entry without a
builder, does not compile). One generator, server-only, drawn from the database. Guarded by tests:
every entry draws on the server, the addon stays in one function, no browser upload.

**Weaknesses.** The composer draws gallery families from the page's base facts only, so
voices/question/catalyst compose cards withhold. The in-flight dedupe of draws is per instance. See
[tech-debt.md](tech-debt.md).

## Feedback and improvements

- **2026-10-16 architecture revision (P7)**: `services/shareImages` became `services/shareCards`
  (with the custom slots, the share overrides from `services/admin` and the board facts); it is
  framework-free: firing draws moved to the callers (`app/_shared/share/draws.ts`, in `after()`), so
  the service lost its Next work-unit import and `runInBackground`. The draw's board facts read
  `services/nominations` instead of our own `/api/v2/*` over HTTP (X8: one rate-limit bucket for
  every viewer, a second network hop). The hub gallery reads the same facts through Server Actions.

- **BLD-2494 (2026-09-15)**: a client-minted, existence-checked card turned a missing input into
  permanent data. The server mint and the facts-from-database rule end that class.
- **2026-10-14 audit**: four parallel family lists, browser uploads through a public route, codes that
  named files never stored, sweeps that missed dark twins and slug folders, `?t=pd` on pages that
  ignore it, a speaker card minted for fans, and the canvas addon in every page function. All resolved
  by the rebuild above.
- **2026-10-14 merge (decisions 15–24)**: revision keys gave way to deterministic slug addresses
  (no duplicates; `since` handles a redraw); the hub stopped drawing on open; slugs replaced handles,
  ids and invite codes (the hyphen-stripping subject was a bug); a client cache layer, a slot, a frame
  and per-surface cards collapsed into one carousel; the old share modals moved to `legacy/`.
  Retired routes (handlers in `legacy/pages-router/api/`): `/api/v2/share-image/{upload,prewarm}`,
  `/api/v2/episodes/[id]/moment-card`, `/api/v2/admin/hub/card-upload`, `seo-preview/clear-variant`,
  `/api/v2/share-overrides`.
- **2026-10-14 empty photo frames**: the draw test stubbed every photo with the cream card field
  and checked only size and bytes, so its JPEGs (also served into the carousel screenshots) showed
  empty frames while real staging draws had their photos. Fixed by the "Every photo, or no card" and
  "Every font, in its own face" rules (playbook): a photo that does not load stops the card instead
  of storing initials; TIFF bytes (which crashed the canvas addon), AVIF and SVG go through sharp;
  `loadCandidateImages` asks only for drawn photos; Skia matched the four Author faces by their
  internal weights (400 drew Medium, 600 drew Bold) until each became its own family. The test now
  draws real fixture photos and checks each one is visible.
- **2026-10-14 dead fan avatars**: one rotated X avatar withheld every card that pictured its fan.
  The rule now holds for primary photos only: each template classifies its slots (`PHOTO_SLOTS`),
  and a dead secondary avatar is drawn as initials and logged with its slug.
