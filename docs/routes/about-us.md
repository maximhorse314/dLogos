# /about-us

_/about-us: the about page_

## Architecture

**Status: Built** (2026-10-06, branch `feature/about-us-dialogos`; revised 2026-10-07 on
`feature/about-us-v4`: the hero opens on dLogos over two rows of asks, the name story is one
morphing word, the podcast era is a microphone, and two sections joined, the case files and the
discourse market). Who dLogos is, in the /vision register: dark, Author at light weights, live
numbers where the page makes a claim. Replaces the
2026-09-29 App Router copy of the old about page (`app/(app)/about-us/`, described in
[content-pages-app-router.md](content-pages.md)); the parked Pages twin
(`legacy/pages-router/pages/about-us.tsx`, `components/about/`) is untouched.

### Design pillars

1. **The page is a dialogue.** Eight lettered sections, one per letter of διάλογος (δ ι ά λ ο γ ο ς).
   Each opens with its sigil and states its point in its h2. (An earlier round put a visitor's
   question over every heading, with a teal "fan" mark; it was cut as too busy.) Two sections carry
   no letter: the case files (after the lineage, heading only) and the discourse market (after the
   charter, with a "Where this goes" eyebrow); while one is on screen the rail keeps the letter
   before it lit.
2. **The word is the spine.** A rail of the eight letters runs down the left edge (≥1280px) and
   lights the current section; every section's sigil shows the word so far (past letters dim, the
   current one gold, the rest ghosted), so on a phone the word still completes as you read.
3. **Standalone, with the site nav and footer** (the /for-hosts and /for-guests pattern):
   `app/(standalone)/about-us/`. The top bar comes from `PersonaNav`: the site nav in its dark tone,
   fixed over the hero, signed out; the page's own header (with "Book a call") signed in. The shared
   `SiteFooter` sits inside the page's `.dark` root. The fixed bar hands its height down as `--nav-h`:
   section anchors land below it and the name story's sticky stage pins under it.
4. **Live where it claims, honest where it cannot.** Totals and up to nine live nominations (three
   on screen, rotating) are read at deploy (`cacheLife("deploy")`); each read degrades on its own and hides its piece. "How it works" tags
   every step: voting and boosting are live, pledging is "rolling out". The charter states only
   what is established (dLogos is a PBC, and its public benefit); the governance constitution in the
   company's PBC note is proposed, so the page leaves it out, and a test keeps it out.
5. **Server markup, three islands.** Everything is server HTML (crawlers read every section, every
   case file and every market caption; with JS off the page is complete). Islands: the hero word
   field, the page effects, and the market stage (whose orb field is a separate chunk). Only the
   page effects load with the page: the word field and the market stage render their first state
   on the server (`WordFieldView`, `MarketStageView`) and their code loads late through the shared
   `Deferred` (`islands/lazy.tsx`): the word field after `load`, the stage as it nears the viewport.

### Key considerations

- **Image budget** (the firewall allows 50 `/_next/image` requests per 10 s per visitor): the marks
  of the live nominations are the page's only optimizer images: six for the three cards on screen,
  then two more per turn of the rotation (queued cards are `hidden`, so their lazy marks wait). Everything else is a
  committed static file: the founders, the lineage art (the podcast era's microphone included) and
  the ten case-file portraits (Wikimedia Commons, 4:5, each credited by author and license under its
  panel; inactive panels are `hidden`, so their portraits wait). The seal and the platform icons are
  inline SVG. The market's orb field carries no faces (see the trade-offs).
- **Which nominations go live** (`_lib/loaders.ts`, choices in `_lib/live.ts`): the nominations with
  the most votes that carry a fan's words. The pool is the top 30 of all time and the top 30 of the
  last 30 days. Each card quotes, in order of preference, the top fan question filed on it, else the
  top fan topic, else a comment a fan left with their vote (featured first, then the longest that
  fits). Topics exclude AI-seeded rows; topics and comments exclude staff (`isDLogosEmail`, or the
  house account); comments also exclude admin personas (`source: "admin"`), private signatures,
  testnet seed rows (`ceed0000-` ids) and test text ("QA E2E…", "Hello world"). A nomination with no
  fan words gets no card. Sixteen candidates get exact counts from `nomination_signatures`;
  `pickLive` ranks by the count (votes this week breaking ties), one card per guest, at most two per
  show, nine cards. `dealSlots` deals them round-robin into three slots, so the first screen is the
  top three.
- **The rotation** (`AboutEffects` effect 10): every 5 s one slot, in turn, cross-fades to its next
  card (the arriving card rises 8px into place, the leaving one fades and is then `hidden`); the
  cards in a slot share one grid cell, so a turn never changes the page's height. Like the case
  files, its timer counts only real time on screen with the pointer and focus elsewhere. Reduced
  motion: the first three stand.
- **The word field** (`islands/WordField.tsx`, geometry in `_lib/wordField.ts`): the word is drawn on
  an offscreen canvas, its ink sampled on a 3-4px grid, and ~one particle per 90px² (480 to 1,700) is
  sent to those points. The page passes one word, dLogos (visitors do not read Greek), which the
  crowd gathers into and holds; given several words the field turns between them, matched by x so a
  morph reads left to right, and a tap turns it (a Greek word is set in a serif with Greek glyphs).
  The loop stops off screen and in a hidden tab; reduced motion draws the word once, still. The
  server's text stays until the first frame is drawn.
- **The asks under the hero**: two rows of fan requests drift opposite ways, CSS only (each track is
  two copies of its row sliding half its width per lap; the copy is `aria-hidden`), one card at a
  time lit "+1 counted" (every card runs one 33.6 s cycle from its own offset). Each card carries its
  platform's house icon (X, YouTube, Reddit, Spotify, Discord, Apple Podcasts, Threads). They are
  written examples of the genre, and the region's label says so. Hover pauses a row; reduced motion
  stills both.
- **The name story** is a sticky stage over a 250vh track; the step marker crossing the middle of
  the screen sets `data-beat`, and one word turns through dia·logos, dLogos (the d goes gold) and
  decentralizing the Logos. Pieces that come and go open by width (`data-on` lists their beats), so
  the d and "ogos" never jump. Without JS the first beat shows and all three bodies are in the HTML.
- **The podcast era** is a studio microphone with a red "Rec" light and a clock three hours in,
  which `AboutEffects` advances while the card is on screen.
- **The case files** (no letter): five exhibits behind tabs, each two gold-framed portraits and three
  beats. Exhibit A is the Hotez × RFK Jr. debate that never aired ($2.6M+ pledged in posts, shown
  between the portraits); B to E show "View nomination" to the pairing's live nomination on
  dlogos.xyz (`CaseFile.nomination`, a relative path checked against prod; on testnet those slugs
  may 404). Exhibit A has no nomination on prod. `AboutEffects` wires
  the tabs (click, arrow keys, roving tabindex) and turns them every 10 s on a timer that counts only
  unpaused time (on screen, pointer and focus elsewhere); the active tab's underline fills in step
  and pauses with it. Never an animation callback (g50).
- **The discourse market** (no letter): copy and a now/next/later ladder beside the vision page's
  orb field. `islands/MarketStage.tsx` renders the five role chips and every caption (one showing,
  turning every 4.2 s, held 9 s after a choice); its field (`islands/MarketField.tsx`) loads when the
  section is within 900px. The field is /links' port of the vision engine
  (`links/_components/field/`) drawing the vision page's cluster (`_lib/marketField.ts`) on the
  page's dark; hovering, focusing or tapping an orb shows its role. The canvas runs past its box and
  fades out, so it has no rim.
- **The closing section (ς):** the mission is its h2, set large and lit word by word as it rises
  (`--lit` written on scroll, one frame per frame; fully lit without JS or under reduced motion),
  then the three values, then the charter: a framed panel with a seal whose ring turns (a transform
  on its own `<svg>` box, so it composites; static under reduced motion), the headline that breaks
  only between its phrases, and the three parts of the public benefit.
- **Reveal on view** arms only blocks that start below the fold, and nothing under reduced motion or
  in a hidden tab; reduced motion zeroes every duration and delay (g109).
- **Errors are never cached:** each cached body holds a failure or an empty answer for seconds
  (`usable` over `nullOnFailure`, caching playbook §1); the fallback sits outside the cache.

### Components and files

| Piece | File | Notes |
|---|---|---|
| Route, metadata, JSON-LD (breadcrumbs, AboutPage + Organization `dLogos, PBC` with founders) | `page.tsx` | built at deploy (`◐`, 30-day revalidate); frame first |
| Copy, spine | `_lib/content.ts` | register, spine spelling, honest tags, PBC scope, case credits and image sizes pinned by `_lib/__tests__/content.test.ts` |
| Market cluster, timings; the recording clock | `_lib/marketField.ts`, `_lib/clock.ts` | the cluster's reach stays inside the canvas's unfaded middle; tested in `_lib/__tests__/marketField.test.ts` |
| Live reads | `_lib/loaders.ts` | totals (`services/discovery` `getSiteTotals`: podcasts, profiles and speakers are the planner's estimates, never a scan; votes and nominations one scan of the visible signatures), live nominations with their quotes (`rankNominations`, `services/discovery` (showcase) `listPairTopics` / `listVoteComments`, `countNominations`); `use cache` + `cacheLife("deploy")` |
| Live choices | `_lib/live.ts` | which fan words a card quotes, which nine nominations show, how they deal into three slots; tested |
| Word field geometry | `_lib/wordField.ts` | ink sampling, spreading, left-to-right assignment, font fit; tested |
| Sections | `_components/sections.tsx`, `about.module.css` | server markup, including the seal (`Seal`) and charter (`Charter`) |
| Islands | `islands/WordField.tsx`, `islands/AboutEffects.tsx`, `islands/MarketStage.tsx` (+ `MarketField.tsx`, lazy); their server views `WordFieldView.tsx`, `MarketStageView.tsx`; `islands/lazy.tsx` (late loading) | canvas loop; PostHog + `about.pageView`, spine, name beats, case-file tabs, the mic clock, reveals, `about.bookCall`, the mission's scroll light; the market's roles and orb field |
| Orb field (shared with /links) | `app/(standalone)/links/_components/field/` | engine, hit layer, node colours (`nodeColors.ts`); see docs/tech-debt.md 2026-10-07 |
| Platform icons | `components/ui/atoms/icons/components/` | the house set, with Spotify, Apple Podcasts and Threads added (Simple Icons paths, CC0) |
| Links | `app/_shared/islands/BrowsePageEffects.tsx` (shared) | tracked CTAs (a mark that fails shows its initials through the document's `ImageFallbacks`) |
| Images | `public/images/about/*.webp`, `public/images/about/cases/*.webp`, `public/pitch/*.jpg` | lineage art and the microphone at their real size; case portraits (4:5, Commons, credited); founder photos |

```mermaid
flowchart LR
  P["page.tsx (server)"] --> L["_lib/loaders.ts"]
  L -->|"use cache, deploy"| T["services/discovery: totals, rankings, counts"]
  L -->|"fan questions, topics, vote comments"| SC["services/discovery (showcase)"]
  T --> DB[("nomination_signatures, topics, profiles, podcasts")]
  SC --> DB
  L --> C["_lib/live.ts pickLive"]
  P --> S["_components/sections.tsx"]
  S --> W["WordField island"]
  S --> E["AboutEffects island"]
  S --> M["MarketStage island"]
  M -->|"within 900px"| MF["MarketField chunk"]
  MF --> LF["links field engine (shared)"]
  S --> F["SiteFooter (shared)"]
```

### Trade-offs

- **Live cards, not the shared `NominationCard`**: no vote button here (the page sends people
  to the nomination), so no nominate host island on an about page.
- **Votes first, quote required:** the cards are the biggest nominations a fan has said something
  about. On prod in October 2026, 5 of the top 30 carried a fan question or topic, so most cards
  quote a vote comment. The comment filters are heuristics (length, test words); a dull real comment
  ("would love to see it") can still win when it is the only one.
- **No link to the vision page from the market**: the section ends on the field.
- **The charter shows the established facts only**, so it reads shorter than the PBC note it comes
  from; the proposed governance can join it once adopted.
- **The market's orbs carry no faces.** On the vision page a hovered orb spirals out its people;
  here that is forty more optimizer requests beside the footer's own, past the firewall's limit, so
  an orb answers with its role's caption instead.
- **The asks are examples, not quotes.** Real posts would need sourcing and permission; the region's
  label says they are examples.
- **The case portraits are recoloured in CSS** (grayscale); the files are 4:5 crops of the published photos, kept in colour.

### Strengths & weaknesses

**Strengths:** one copy table under a register test; no client data library; two islands; complete
without JS; the image budget is designed, not hoped for.

**Weaknesses:** the founders' lines are Ankit's own claims (as on /vision), not independently
sourced; the lineage images are committed by hand; the word field costs a canvas loop while the hero
is on screen (paused otherwise); the seal's ring text is fitted with `textLength`, which a browser
that ignores it on `<textPath>` draws a little short.

### Feedback & improvements

- If the founders' lines change, change them on /vision too (`prototypes/vision-2/components/copy.ts`),
  or move both onto one shared constant.
- The orb field lives in /links' route folder and in the vision prototype; lift it to `app/_shared`
  when a third page needs it (docs/tech-debt.md 2026-10-07).

## Working notes

### Architecture v2 (PR 11, 2026-10-10)

Tier: **deploy** (built by `next build`, `◐`, revalidate 30 days; nothing invalidates it). Shared by the five persona pages: the reads go through `services/discovery` (rankings,
totals, exact counts) and `services/discovery` (showcase) (recent public voters, a nomination's voters, fan
questions and topics, vote comments, speaker totals and categories, a show's activity), reached
through `app/_shared/lib/{discovery,showcase}.ts` (Drizzle). Photos and artwork are HEAD-checked once per
build (`_audience/media.ts`) and render from their source URL (no image proxy). `PersonaNav` reads
no request data: both bars are static and `html[data-auth]` picks one; `AuthHintCheck` (one boolean Server Action, `loadSignedInAction`, after hydration, only when the hint says signed in) corrects
the hint (no space). Every read is `"use cache"` + `cacheLife("deploy")` inside `createDeployRead`
(a read that fails during the build turns its region into a per-request hole instead of baking an
empty one).

| Region | Tier | Suspense fallback | In the built HTML |
|---|---|---|---|
| Frame (hero, name story, lineage, case files, gap, how, team, values, market) | static | none needed | yes |
| "Now": totals (`about-totals`) | deploy | the four labels over number bones | yes |
| "Now": live nominations (`about-live`) | deploy | three card skeletons, every slot at its height | yes |
| Site footer strip | deploy | its 60 px box | yes |

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `ƒ` (`instant = false`, top-level await, `PersonaNav` read cookies) | `◐`, 30d |
| First-load JS (route-bundle-stats, raw / gzip) | 1,018 / 318 kB, 23 chunks | 961 / 299 kB, 21 chunks |
| Built HTML | none (rendered per request) | 211 kB |
| First byte (browser / Googlebot / GPTBot, local `next start`) | — | 10 / 4 / 62 ms; whole document 36 ms after warm-up |
| Bots | — | GPTBot gets the h1, the totals and all 27 live-card markups (inside hidden blocks) |
| `check:skeletons` 1440 / 390 | — | every region within 0 px; CLS 0 / 0 |

`<img>` stays for the committed static art (lineage, case portraits, founders): next/image would
send them through the optimizer and spend the 200-per-10-s firewall budget the live marks need.


### Lazy islands (2026-10-14)

The word field (after `load`) and the market stage (near the viewport) load through the shared `Deferred`. Measured on local `next start` against the base (`arch/pr19-final` at d07945a8f), mobile
Lighthouse interleaved base/after, median of 3:

| | Before | After |
|---|---|---|
| First-load JS (raw / gzip) | 1,056 / 329 kB, 24 chunks | 1,038 / 323 kB, 24 chunks |
| Lighthouse (score, TBT) | 70, 115 ms | 68, 128 ms |
| `check:skeletons` 1440 / 390 | every region within 1 px; CLS 0 | every region within 1 px; CLS 0 / 0 |

At 390 a font swap shifts the hero CTA row by 0.05 now and then, on the base build too (fixed
below).

### Author's fallback (2026-10-15)

The swap shift was Author's fallback: next/font's `adjustFontFallback` sized Arial from the
variable font's default instance, which is Bold, so the fallback ran about 7% wider than the
copy (350–400). Every cold load moved the hero's centred title and lede, the CTA row and the
asks when Author arrived. `lib/fonts/author-fallback.css` (generated by
`scripts/author-fallback.mjs`, see `lib/fonts/index.ts`) replaces it on every page: Arial per
weight band and glyph group, sized to Author and calibrated on the copy of the persona pages
and `/`. Fonts held 1.5 s (Playwright), 390, ten loads each:

| | Before | After |
|---|---|---|
| CLS per load | 0.0443, 0.0435, 0.0439, 0.2493\*, 0.0439, 0.0435, 0.0442, 0.0442, 0.0441, 0.0440 | 0.0006 on all ten |
| What moves | hero title, lede, CTA row, ask cards | nothing visible: the reverse asks row's hidden second copy |
| Swap simulated, 390 / 1440 | 0.047 / — | 0.0006 / 0.0001 |
| `check:skeletons` 1440 / 390 | — | every region within 1 px; CLS 0 / 0 |
| Lighthouse mobile (score, FCP, LCP, CLS), median of 3 | 37, 2.0 s, 6.1 s, 0 | 78, 1.8 s, 5.6 s, 0 |

\* That load also caught the hero laid out with only its eyebrow (a slow server response
painted mid-parse), not a font effect. The Lighthouse scores differ by machine load (before:
TBT 1–16 s while other builds ran), not by this change; the CSS adds 2.3 kB gzipped. The
0.0006 left is the reverse row's second copy: its layout offset is the first copy's width,
which moves a few pixels when wrapped card lines change by a subpixel, while its transform
cancels the move on screen (sources report dx 0–1). Removing it would mean mirroring the row.
The other persona pages and `/` measured 0.0001–0.0011 before (nav links, `/`'s hero) and 0
after; what remains on `/` and `/links` is the cycling word, seconds after the swap.

## Tech debt

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

### [S2][bug] The discourse field exists three times (2026-10-07)

The five-orb field (canvas engine, vortex layer, marks, rosters) lives in
`prototypes/vision-2/components/`, again inside the static `/vision` bundle (`public/vision.html`, built
from `docs/pitch/vision-v2-source`), and now in `app/(standalone)/links/_components/field/`, copied
because the app tree does not import `prototypes/`. The /links copy adds a light palette and anchored
orbs (`place`) and drops the scroll reveal. If the field is used again, move the /links copy to
`app/_shared/sections/discourseField/` with those as options and point the prototype at it.

### [S3][cleanup] The discourse-market field lives in /links' route folder, and in a prototype (2026-10-07)

The vision page's orb field has two copies: `prototypes/vision-2/components/` (the source of
`public/vision.html`) and its App Router port in `app/(standalone)/links/_components/field/`. The
port now has two consumers, /links (orbs in the card's margins) and /about-us (the market section,
`about-us/_components/islands/MarketField.tsx`, which imports it from /links' folder). Additive
options made it shareable without changing /links: the engine takes an optional `base` colour and
reads only each node's colour, the vortex layer takes an optional `hitLabel`, and the hit target
resets its button chrome; the five node colours moved to `field/nodeColors.ts`, the one source for
both pages. Fix when a third surface needs it: move `fieldEngine.ts`, `NodeVortexLayer.tsx`,
`Marks.tsx`, `vortexLogic.ts`, `nodeColors.ts` and `field.module.css` to `app/_shared/` (leaving
/links' `roster.ts` and `DiscourseField.tsx` behind), and rebuild the vision bundle from the same
code. Note: /about-us runs the field without vortex faces on purpose (forty more optimizer requests
next to the footer's own would have passed the firewall limit, 50 per 10 s until 2026-11-05; see the entry at the top).

### [S3][dx] Founder lines live in two copy tables (/about-us and /vision) (2026-10-06)

The founders' names, roles and bio lines are written twice: `app/(standalone)/about-us/_lib/content.ts`
(`TEAM.founders`) and `prototypes/vision-2/components/copy.ts` (`TEAM.founders`, the source of
`public/vision.html`). The about page took the /vision lines on purpose (Ankit's published claim set),
adding the deck's "BS, Northwestern" for Brian, so the two already differ by one line. A change to a
founder's bio has to be made in both. Fix: move the founders into one shared constant (e.g.
`constants/founders.ts`, zod-free plain data) that both pages import, and rebuild the vision bundle.

### [S3][cleanup] Legacy Navbar / MobileMenu retirement (signed-out chrome deprecated) (2026-08-12)

Signed-out visitors now get the delphi `<Nav>` (`DelphiNavChrome`) on every
AppLayout route (`AppLayout.showDelphiNav`; fixed on the browse indexes, in-flow
everywhere else), so `legacy/pages-router/components/Navbar.tsx`'s desktop branch and the signed-out
`legacy/pages-router/components/MobileMenu.tsx` sheet are unreachable through AppLayout. Remaining
live surface, in retirement order:

- **LandingLayout** (`legacy/pages-router/components/ui/layouts/LandingLayout.tsx`) still mounts the
  legacy Navbar at all widths for its three consumers: `/about-us`,
  `/podcasts/nominate` (orphaned flow, deletion candidate) and `/for-fans`
  (legacy `LandingPage`, deletion candidate). Converting or deleting those pages
  retires the desktop branch entirely.
- **Signed-in mobile bar + sheet** — Navbar's `lg:hidden` branch + MobileMenu
  (rebuilt to the landing anatomy in PR #2058). Retiring these needs a signed-in
  delphi mobile-menu design; until then they stay.
- **Podcast Shaper** branches inside Navbar — likely dead already (the brand
  bypasses AppLayout via `_app.tsx` `isLandingPageNoAuth`), unverified.

Once LandingLayout's consumers are gone: delete Navbar's desktop grid + the
signed-out MobileMenu paths, and fold the survivor into a purpose-named
signed-in mobile bar. Note the legacy bar owned the global Cmd/Ctrl+K shortcut;
the delphi Nav now registers its own copy (`legacy/pages-router/prototypes/delphi-landing/components/Nav.tsx`),
and the third copy lives in `TopNavbar` — collapse to one listener when the bar
consolidation happens.
