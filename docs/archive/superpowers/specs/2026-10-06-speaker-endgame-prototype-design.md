# Speaker endgame prototype: design

**Status:** design approved in conversation 2026-10-06 (three parts); this spec is pending Ankit's review.
**Owner:** @ankit. **Claudestate task:** t219. **Worktree:** `.claude/worktrees/speaker-endgame`
(branch `feature/speaker-endgame` off `origin/develop` 6297bf95d).

## 1. Goal

The endgame of the speaker page, built as a front-end prototype for investor demos. A visitor
lands, sees the speaker in the gold ring, and within one screen understands three things: what
they have been saying (conversations), where fans want them (nominations), and what they back
(causes). Deeper sections follow, in order of how far a visitor is willing to scroll.

Success means:

- An investor gets the vision in 30 seconds, on a laptop or a phone.
- Nothing about the speaker's public life is invented. Every external fact carries a source.
- The streaming is visible and deliberate: skeletons shaped like their content, sections
  landing out of order, the intelligence briefing arriving last.
- Light (paper) and signed-in dark both look designed, and a 390px phone works.

## 2. Decisions (Q&A, 2026-10-06)

| Question | Ruling |
|---|---|
| How real is the data | The external record is real and sourced: appearances, takeaways, moments, clips, news, papers, books, causes and public giving. The dLogos platform layer (votes, fans, topics, campaigns, live feed) is mock. One very subtle "Prototype" pill in the hero's top-right corner covers it; no per-item tags. |
| Speakers | Demis Hassabis (research, technology), Zohran Mamdani (politics), LeBron James (sports), Elon Musk (technology). |
| Look | Paper, elevated: light-first delphi, futuristic through depth, gold light and motion. A dark twin for signed-in visitors. |
| Placement | Inside the app shell: `/prototypes/speakers` (index) and `/prototypes/speakers/<key>`. |
| Approach | A, a frozen snapshot with staged streaming. Rejected: B (live reads of prod's public API: the meeting would depend on it), C (a flag on the live speaker page: previews read the staging database and it touches the live page). |

Why the dLogos layer is mock: a read-only probe of prod on 2026-10-06 found it thin for three of
the four speakers (13 to 17 votes, team test accounts among the top fans, topics nearly all
AI-seeded). Musk alone had real depth (18 shows, 214 votes, 201 fans).

## 3. Page anatomy

Top to bottom. "Real" means researched with a source; "mock" means invented platform activity.

| # | Section | Shows | Data |
|---|---|---|---|
| 0 | Prototype mark | A small, faint "Prototype" pill, hero top right | n/a |
| 1 | Hero | Gold-ring portrait inside a slow 3D orbit of the shows they recently appeared on; name; one-line role; domain chips; the **triad**; Vote and Share | Portrait, role, chips, orbit shows: real. Triad: see below |
| 1a | Triad | **Conversations**: recent appearances, latest show and date. **Requested**: shows fans want them on, total votes. **Causes**: causes backed, raised through dLogos campaigns. Each anchors to its section | Conversations and causes count: real. Votes and raised: mock |
| 2 | Section nav | Sticky anchor pills: Conversations, Intelligence, Requested, Topics, Causes, Fans, Live | n/a |
| 3 | Conversations | The latest appearance featured (click-to-play thumbnail, three key takeaways); a timeline rail of the last ten guest appearances (show, title, date, duration, takeaways on expand); top moments with timestamps that open the video at that second; most-shared clips | Appearances, takeaways, moments, clips: real. Clip share counts: mock |
| 4 | Intelligence | The agentic briefing: an agent status line ("Compiled from N sources, as of <date>"), a three-line "this month" synthesis, filters (All, News, Papers, Books, Podcasts, Talks), entries with source, date, summary and why it matters. Streams in last | Real. N is counted from the entries' sources |
| 5 | Requested | "Where fans want <first name> next": a podium of the top three shows plus a ranked list with votes, recent backers, an eight-week sparkline and a Vote link per show | Shows real (real artwork); votes, backers, trend mock |
| 6 | Topics | Questions and themes fans want them to cover, with upvotes, each tied to a show where it has one | Mock |
| 7 | Causes | Two or three arch-topped cause panels: the organisation's logo, why they care (a short sourced quote plus context), their real public giving, and the dLogos campaigns funding it now with progress to goal | Cause, why, public giving: real. Campaigns and amounts: mock |
| 8 | Biggest fans | A podium plus a leaderboard; statuses derived from the numbers (earliest backer, most votes, most shows backed); fictional names, initials in teal hexagons | Mock |
| 9 | Live | Votes, pledges, questions, shares and follows ticking in, newest first | Mock |
| 10 | Site footer | From the app shell | n/a |

The **index** (`/prototypes/speakers`) shows the four speakers as gold-ring cards with their
role and domain, for picking one in a meeting.

## 4. Visual system

**Concept: a brass-and-paper instrument.** The page reads like a precise scientific instrument
laid on the delphi paper: gold hairlines, tick marks and orbits, with depth from light and
layering. The gold ring, scaled up into a system. No dark-first neon, no gradient text, no glass
for its own sake.

- **Tokens.** The delphi set (`app/_shared/styles/explore.module.css` `.root` and its
  `:global(.dark)` twin) carried into the page's own module, plus page-specific motif tokens
  (orbit line, tick, halo, shimmer). People wear the gold ring, shows the violet plate, fans the
  teal hexagon (house rules).
- **Hero orbit, the signature.** The portrait sits in a soft gold halo at the centre of a tilted
  3D orbital plane: three hairline gold ellipses, astrolabe tick marks on the outer one. Violet
  show plates (real artwork of recent appearances) ride the rings. Front plates are larger and
  brighter; back plates pass behind the portrait. Pure CSS 3D (a plane tilted with `rotateX`,
  riders counter-rotated to face the viewer), so it is server-rendered with no JS. On load the
  rings draw in (stroke-dashoffset), the plates arrive in sequence, then the plane turns slowly
  (minutes per revolution). The orbit is decorative (`aria-hidden`): the same shows are listed in
  Conversations.
- **Type.** Author throughout. The name at display scale (up to ~100px desktop). Section heads in
  the delphi two-tone form ("Ten conversations. What he said, and what moved people.", the second
  sentence muted). Tabular numerals for every figure. No mono, no all-caps labels.
- **Surfaces.** Raised paper cards with hairline borders and long, soft, low-opacity shadows.
  The delphi arch radius becomes the cause panels' shape: arch-topped windows.
- **Instruments, one per section.** A dated timeline spine (conversations), a briefing sheet with
  a margin rule and entries hanging off a hairline (intelligence), inline SVG sparklines
  (requested), gold-on-hairline progress meters (causes), a podium and ranked rows (fans).
- **Streaming choreography.** The hero paints at once. Every other section holds a skeleton
  shaped exactly like its content, with a warm gold shimmer, and "focuses in" (fade up, blur to
  sharp) when it lands. Sections land out of order. Intelligence lands last on purpose: its
  skeleton is the agent at work, status lines cycling ("Reading 41 sources", "Cross-checking
  dates", "Writing the briefing") while a gold scan line moves over ghost rows.
- **Live feed.** Entries slide in from the top every few seconds with a brief gold flash; the
  only continuous motion below the hero.
- **Restraint.** Easing is the landing's `cubic-bezier(0.2, 0, 0, 1)`. `prefers-reduced-motion`
  freezes everything in its finished state, delays included (gotcha g109). No IntersectionObserver
  reveals: a crawler, a hidden tab or a first paint sees a complete page (gotcha g81).
- **Dark twin.** The same tokens under `.dark`: violet-black paper, brighter gold lines, shadows
  turned to faint glows. Dark exists only for signed-in visitors (gotcha g137), so it is checked
  with a faked session.
- **Mobile (390px).** Portrait centred with a two-ring orbit; the triad as three compact
  columns; a full-width Vote button; the section nav scrolling sideways under the top bar; rails
  swiping with scroll-snap (with matching `scroll-padding`, gotcha g112); panels one per row.
- **Copy.** The German register (docs/german-copy.md): no em dashes, no exclamation marks, no
  hype adjectives, figures with units.

## 5. Architecture

All new files; nothing existing is edited except, at the end, `.claude/launch.json` in the main
checkout (one local review entry).

```
app/(app)/prototypes/speakers/
  page.tsx                     index: preview gate, noindex, the four cards
  [speaker]/page.tsx           preview gate → registry gate (real 404) → metadata → hero → nav → sections
  _lib/
    registry.ts                the one registry: speaker keys → dossier; section ids, nav labels, titles, order
    schema.ts                  zod: the research dossier and the mock layer (the shapes' single source)
    data.ts                    cached getters: the dossier (instant) and each section's slice (staged delay)
    stream.ts                  ?stream= → per-section delays (pure)
    derive.ts                  triad, podium, fan statuses, sparkline points, campaign totals (pure)
    jsonld.ts                  structured data (pure)
    format.ts                  dates, durations, money, compact numbers (pure)
    __tests__/                 schema, derive, stream, jsonld
  _data/
    research/<key>.json        real, sourced (written by research agents, then verified)
    mock/<key>.ts              the mock dLogos layer (hand-authored seeds)
  _components/
    endgame.module.css         the visual system (delphi tokens, instrument motifs, .dark twin)
    Hero, Orbit, Triad, PrototypeMark, SpeakerNav
    sections/                  Conversations, Intelligence, Requested, Topics, Causes, Fans, Live
    skeletons/                 one per section, shaped like it
    islands/                   ClipPlayer, LiveFeed, ShareButton (the only client components)
```

- **Gates.** `process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true"` → `notFound()` (as
  `app/(standalone)/swipe/page.tsx`; production sets it false). An unknown key → `notFound()`
  before any Suspense, so it is a real HTTP 404. `robots: noindex, nofollow`.
- **Streaming.** The hero, triad and nav render from the dossier with no delay. Each section is
  an async Server Component wrapped, by the registry map, in `<section id>` →
  `SectionErrorBoundary` (`app/_shared/boundaries/`) → `<Suspense fallback={its skeleton}>`. Its
  getter resolves after the delay `stream.ts` assigns for `?stream=off | normal | slow` (normal
  roughly 0.3 to 2.2 s, Intelligence last; slow 2.5×; off zero). Reading `searchParams` makes the
  route dynamic, so every request streams.
- **Client islands** (the interactivity budget, migration doc §10):
  - `ClipPlayer`: a server-drawn thumbnail button that swaps to a `youtube-nocookie.com` iframe
    on click, starting at the moment's second; falls back to a plain link where embedding is
    refused.
  - `LiveFeed`: receives the mock events (each with a fixed `minutesAgo`, so server and client
    text agree) and inserts the queued ones on a timer; static under reduced motion.
  - `ShareButton`: opens the shared `ShareSheet` (`app/_shared/share/`), so sharing goes through
    the existing chokepoint and its `share_v1:*` capture.
  - The Intelligence filter is CSS only (radio inputs plus `:has()`), so every entry stays in the
    HTML for crawlers.
- **Vote.** "Vote for <first name>" links to the real nominate flow,
  `nominateFlowHref({ entry: "nominate", guest: <slug>, returnTo })`. The dossier stores the
  speaker's prod and staging slugs; `registry.ts` uses the prod slug when
  `NEXT_PUBLIC_SUPABASE_URL` points at the prod project (`dicjduxihmitmrniptqe`) and the staging
  slug otherwise (every deployment that serves this route reads staging today).
- **Section nav.** Sticky under the shell: `top: var(--shell-top, 0px)`, the offset the signed-in
  top bar publishes (AppShell); plain anchor links, `scroll-margin-top` on each section so a jump
  clears the bar and the nav.
- **Images.** Portraits, show artwork, YouTube thumbnails and charity logos all go through
  `getProxiedImageUrl` / `resolveAvatarSrc`, server-drawn under the `AvatarPhoto` leaf so a
  failed image falls back to initials or the plate's fill.
- **Analytics.** Share is captured by the chokepoint; Vote lands in the existing flow, which
  captures the vote. No new events (prototype).

## 6. Data

### Research dossier (real)

One JSON file per speaker, validated by the zod schema in tests and at load:

- **Identity:** name, first name, one-line role, domain chips, `sameAs` links (Wikipedia, X,
  official site), awards where public, the portrait (URL, credit, licence if not our own), the
  prod and staging dLogos slugs.
- **Appearances:** the ten most recent podcast guest appearances: show (name, artwork URL),
  episode title, date, duration, URL (YouTube preferred, with its video id), three key takeaways
  in our words, one or two moments (second offset, a one-line description, optionally a verbatim
  quote of at most 15 words), and the source.
- **Clips:** four to six real clips (title, YouTube id, show, date, duration, source).
- **Briefing:** 12 to 20 entries across news, papers, books, podcasts and talks: our title, a
  one-sentence summary, why it matters, date, publisher, URL. Plus a three-line synthesis of the
  newest developments.
- **Causes:** two or three: organisation (name, site, logo, every.org slug if any), why they care
  (context in our words plus an optional sourced quote of at most 15 words), public giving
  (amount, year and source where a figure is public; otherwise the documented involvement), and
  named initiatives.

**Research protocol.** Four research agents run in parallel, one per speaker, each writing its
JSON against this schema. Every fact has a source URL. Takeaways, summaries and titles are written
fresh, never copied from an article. A quote is verbatim, at most 15 words, and sourced. Where
fewer than ten guest appearances can be verified, the file holds what is verified rather than
padding. After the agents finish: schema validation, a spot-check of several facts per speaker
against their sources, and a check that every image URL loads through the proxy.

### Mock dLogos layer

Hand-authored per speaker, on real shows with real artwork:

- Requested: shows with votes and an eight-week weekly series; recent backers.
- Topics: questions and themes with upvotes.
- Campaigns: per cause, the nominations funding it with pledged amount, goal and backers.
- Fans: fictional names (initials only, no photos), votes, shows backed, first-backed date.
- Live: events (vote, pledge, question, share, follow) with a fixed `minutesAgo`.

Every total is computed in `derive.ts`, never typed: total votes, the podium, campaign sums,
"raised through dLogos". Where a figure cannot be derived (total fan count), tests assert its
relationships instead: fans listed ≤ fan count ≤ total votes; a show's weekly series sums to no
more than its votes; the podium is the top three by votes. Scale is believable for a future
dLogos: thousands of votes, ordered by fame (Musk largest).

## 7. SEO

- `generateMetadata`: title "<Name>: conversations, causes and fan demand | dLogos", a real
  description, the portrait as the Open Graph image, `noindex, nofollow` (a preview route).
- JSON-LD from `jsonld.ts`: `ProfilePage` with `mainEntity` `Person` (name, role, `sameAs`,
  awards, image), the appearances as an `ItemList` of `PodcastEpisode` (series, date, duration,
  URL), the briefing as an `ItemList` of `NewsArticle` / `ScholarlyArticle` / `Book`.
- Semantic HTML: one `h1`; an `h2` per section; `article` and `time datetime` per entry; real
  links. Every entry is in the server HTML (no client-only content).

## 8. Verification

- Jest (`_lib/__tests__`): all four dossiers pass the schema (sources present, dates valid,
  quotes at most 15 words, well-formed YouTube ids); derivations and their relationships; the
  structured data; the stream profile.
- `tsc`; eslint once before handover; `next build` (a page change needs it, gotcha g149).
- Playwright against `next start` with `NEXT_PUBLIC_PREVIEW_ROUTES=true`: the index plus the four
  speakers at 1440 and 390, light and signed-in dark (faked with the `dlogos_user` cookie, gotcha
  g170). Assertions: zero page errors; one `h1`; every section resolves; skeletons are visible
  before content under `?stream=slow`; no horizontal overflow; every image decoded; the Prototype
  mark present; the JSON-LD parses; robots `noindex`.
- Screenshots to Ankit, then a `.claude/launch.json` entry so he can click through.

## 9. Out of scope

A real agent pipeline; real votes, pledges or other writes from this page (Vote hands off to the
existing flow); admin tools; caching; new analytics events; any change to the live speaker page.

## 10. Risks

- **Research accuracy.** Mitigated by a source per fact, fresh wording, the 15-word quote rule
  and spot-checks. If a speaker has fewer than ten verifiable recent appearances, the page shows
  fewer.
- **Image rot.** X avatars rot (gotcha g209); prefer stable sources, always proxied, always with
  an initials or plate fallback.
- **Embedding refused.** Some YouTube videos refuse embedding; the player falls back to a link.
- **Staging slugs.** Prod and staging slugs differ; the Vote link picks the deployment's.
- **Real names, mock activity.** The mock layer is attached to real people by Ankit's ruling,
  covered by the Prototype mark. The mark must stay visible in screenshots and recordings.
