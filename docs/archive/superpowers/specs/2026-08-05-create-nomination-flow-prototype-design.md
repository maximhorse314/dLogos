# Create-nomination flow prototype — design

Status: Building · Route `/prototypes/nominate` · Branch `feature/pledge-flow-redesign`

## What this is

A prototype of the create-nomination flow rebuilt in the delphi-landing design
language. The production flow is the engage modal
(`components/engage/PreviewHero.tsx`): two small dashed placeholders reading
"Pick a guest" and "Pick a podcast" with a chevron pair between them, above a
search field and a grid of faces. It works, and it asks the fan to fill in a
form.

This prototype treats the same moment as the thing the product is actually
about: putting two names in a room together. The pairing gets a full viewport,
both sides are alive before you touch anything, and the moment they meet is the
payoff rather than a state change.

## Design pillars

1. **The pairing is the product.** Everything else on the page serves the
   moment two marks land beside each other.
2. **Alive at rest.** Both sides drift before the fan does anything, so the
   surface reads as a room already full of demand, not an empty form.
3. **Honest at the payoff.** The reward sentence is derived from real data, and
   it says something different when the pairing already exists than when it
   does not. See "The honest payoff" below.
4. **One design language.** Tokens, marks, buttons and copy register come from
   the landing prototype. Nothing new is invented that the page already has.

## Key considerations

**Concurrency.** `prototypes/delphi-landing/` is edited by a second session
(t61). This prototype gets its own directory and its own stylesheet, and reaches
into delphi-landing for **data and helpers only** (`NOMINEES`, `WALL_SHOWS`,
`img`, `artThumb`, `initialsOf`). It never edits `landing.module.css`. Commit the
whole `prototypes/nominate/` directory (j423).

**Motion under a hidden tab.** Selection commits on a timer, never in an
animation callback. A hidden or backgrounded tab pauses requestAnimationFrame,
so a state change gated on `onComplete`/`animationend` deadlocks the flow
permanently (g50). Every stage also has a reduced-motion path that lands on the
final frame.

**Images.** Every external URL resolves through delphi-landing's `img` /
`artThumb` exactly once, never twice (g66/g67). Show artwork is requested at
tile size, because the raw megaphone/imgix URLs carry `max-w=3000` and cold
render for seconds (j337).

**Prod build.** The `.preview.tsx` extension only renames the route, it does not
strip the page from a production build (g53). The page returns `notFound` unless
`NEXT_PUBLIC_PREVIEW_ROUTES === "true"`, the same guard `/prototypes/match`
uses.

## The stage (step 1: Pair)

Full viewport, three columns.

- **Left rail** — speaker faces as domes (`90px 90px 6px 6px`, the page's
  grammar for a person), two columns drifting in opposite directions on ~90s
  laps. Doubled track with a `translateY(-50%)` wrap, the same mechanism as
  `FlowWall`, brought to the foreground and made interactive.
- **Right rail** — show artwork as squared plates in the violet gradient
  border, drifting the other way.
- **Centre altar** — two large sockets (dome left, squircle right) with the
  gold `BlinkerArrow` between them at display scale. The socket that is next to
  fill wears marching ants.
- **Search** — one pill per rail, filtering live on name and handle. No match
  reads "Nothing matches that." Drift pauses while a rail is filtered, because
  hunting a moving target is hostile.

### Selection choreography

Clicking a tile measures its rect, clones it into a fixed-position flier, arcs
the clone to the socket rect, then swaps in the socket's real content and
unmounts the clone. On landing, that rail dims and desaturates, the opposite
socket takes the marching ants, and the opposite search field focuses. Clicking
a filled socket clears it and restores its rail.

### The pop

When the second mark lands: a violet-to-gold radial bloom scales out from the
seam between the two marks, one stroked shockwave ring expands and dies at
700ms, the arrow fires, both marks nudge 8px toward each other and settle, the
sentence typesets, and the count settles through the landing page's digit
scramble.

## The honest payoff

The payoff card is a lookup, not a template.

- The pairing is one of the 22 real open nominations in `NOMINEES` → it states
  the real current count and that the fan would be vote N+1, linking to the
  real nomination page.
- The pairing is anything else → it states that nobody has asked for it yet and
  the fan would be the first.

Both are true statements about production. The alternative (one generic
congratulation) would be inventing a number on the more interesting half of the
cases.

## The rest of the flow

The pair mark shrinks to a header chip and rides every subsequent step.

- **Say why** — one textarea, skippable, with the comment framed as the thing a
  host actually reads.
- **Rally** — share row plus a preview of the card that would be shared.
- **Receipt** — what actually happens next. It states that the vote is public
  and timestamped, and it does not promise a booked episode. No episode has
  aired through dLogos yet, so the flow must not imply one. "Nominate another"
  replays the stage.

## Components

```
prototypes/nominate/components/
  data.ts             derives the speaker and show pools from delphi-landing data
  logic.ts            pure: filtering, pairing lookup, payoff derivation, step model
  hooks.ts            the flier (FLIP), reduced-motion read
  nominate.module.css the design system, tokens copied from landing.module.css
  NominateFlow.tsx    composition root and step machine
  PairStage.tsx       rails, sockets, arrow, pop
  SelectRail.tsx      one drifting, searchable side
  Socket.tsx          one target, empty or filled
  PayoffCard.tsx      the derived sentence and count
  SayWhyStep.tsx
  RallyStep.tsx
  DoneStep.tsx
  __tests__/logic.test.ts
pages/prototypes/nominate.preview.tsx
```

`logic.ts` holds every decision the UI makes so the interesting behaviour is
testable without rendering: which rail is active, whether a pairing exists,
what the payoff says, what a search returns.

## Copy register

German register per `docs/german-copy.md`. Mechanism over mood, one term per
concept, no em dashes, no hype adjectives, no invented counts.

## Verification

- `npx tsc --noEmit` clean, `eslint` zero errors on every touched file.
- Jest over `logic.ts`: filtering, the existing-vs-new pairing branch, the
  payoff sentence, step transitions. Mutation-tested.
- Playwright at 1440 and 390: both rails drift, search filters, a click fills
  its socket, the second fills and the pop fires, the flow walks to the
  receipt, no horizontal scroll, no console errors.
- A reduced-motion pass asserting every stage lands on its final frame.

## Out of scope

No backend, no writes, no analytics. Selections are session-local. This is a
prototype of the interaction, not a replacement for the engage flow.
