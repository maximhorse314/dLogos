# /for-beneficiaries

_/for-beneficiaries — "For Beneficiaries"_

## Architecture

**Status: Built** (2026-10-06, branch `feature/for-beneficiaries`). The cause-facing landing, from
the Claude Design export "Node Pages Beneficiaries", sharpened: eleven sections folded to nine,
every claim checked against what dlogos.xyz does today. Same register as
[/for-hosts](for-hosts.md) and [/for-guests](for-guests.md): dark end to
end, standalone, the site nav in its dark tone (signed out), the shared site footer.

### Design pillars

1. **Honest about the pilot.** A cause standing beside a nomination, and fans pledging to it, are a
   pilot: a nomination page's Pledges section (where the beneficiary card lives) renders only where
   the pledging UI is on (`lib/pledging/pledgingUi.ts`), which is not dlogos.xyz yet, and charging
   is not switched on anywhere. The hero says so beside the headline; every step carries a Live,
   Pilot or Planned tag; the Donations pillar wears a Pilot ribbon; the pledge's charge and
   release are Planned.
2. **Pledging's words, not new ones.** Pledge copy follows `lib/pledging/copy.ts`: the charge waits
   for the episode to be **published** (never "happens", "confirmed" or "airs"), the window is
   `PLEDGE_EXPIRY_WINDOW_DAYS`, the FAQ's fee figures come from `estimatePledgeFeeCents` (dollars,
   never a rate), "pledged" never "raised", "released to" the organization, and deductibility is
   only denied (the FAQ says so outright, as `PLEDGE_NOT_DEDUCTIBLE_SENTENCE` does for fans).
   `_lib/__tests__/content.test.ts` holds every string on the page to those rules.
3. **Live where it can be, labelled where it cannot.** Real: the hero's conversations (the
   most-voted nominations, one per show and one per guest, with HEAD-checked photo and artwork),
   the fans who fly from them (recent public voters, staff excluded) and close the page, the
   platform's nomination and vote counts. Examples, and labelled so: the scattered asks
   ("Examples") and the campaign panel (invented names, "Example" on both cards).
4. **The example cannot contradict itself.** The campaign panel's figures all follow from one
   stated assumption ("about 1 in 8 of them vote", `VOTE_SHARE`) and the example's own numbers;
   rallying alone caps the case at 70%, so the "strong case" line (which names real voices) never
   shows without a voice. `_lib/campaign.ts` is pure and tested.
5. **Built at deploy; server markup, islands only where something moves:** the hero canvas, the
   scattered asks, the campaign panel and the page effects. Each renders its first state on the
   server (the empty canvas, `GatherView`, `CampaignView` read-only) and its code loads as it nears
   the viewport (`islands/lazy.tsx`, the shared `Deferred`).

### Key considerations

- **The persona pages' shared helpers start here.** `app/(standalone)/_audience/` holds the canvas
  kit (`fieldKit.ts`: loop, sprites with the rate-window retry, person/show/fan marks, comets), the
  server helpers (`media.ts`: HEAD checks, render-ready face and artwork URLs, the fan filter,
  `readRecentFans`, `readTopNominations`) and `format.ts`. This page is the first consumer;
  /for-hosts and /for-guests still carry their own copies (docs/tech-debt.md). The stylesheet
  stays per page for now.
- **The hero.** "Your cause" (a glass diamond in the cause blue, a heart above the words) sits at
  the centre; five real conversations ride the orbit, each a gold ring (the guest's photo) beside
  a violet plate (the show's artwork); a fan leaves a conversation at the front and lands on the
  cause as a pledge, and the conversation passing the front wears "Guest on Show". Placed from the
  copy's text lines, re-measured twice a second, as on /for-guests.
- **Image budget.** The Vercel Firewall allows `/_next/image` 200 requests per 10 seconds per visitor
  (see [for-hosts.md](for-hosts.md), "Image budget"). The hero asks for 20
  at load (5 guests, 5 shows, 10 fans, w=128) and retries a failure once after the window resets.
  The closing fan row reuses the canvas's URLs (`spriteUrl`), so it costs no request; the campaign
  panel draws initials. Measured locally: 20 at load, 41 over a full scroll (21 the shared footer).
- **No lead form.** The design closed on a form; nothing on the platform receives cause inquiries
  yet, and a form that posts nowhere breaks the no-silent-failure rule. The close offers the Cal
  call and the team address (`PLEDGE_CONTACT_EMAIL`) instead.
- **The top bar is the site nav, dark** (`app/(standalone)/_components/PersonaNav.tsx`), fixed over
  the hero signed out; signed in, the page keeps its own header. Sections jump below the bar
  (`scroll-margin-top: var(--nav-h)`); "Try a campaign" scrolls smoothly without writing history
  (the App Router owns history state).
- **Layout never jumps.** The campaign card stacks its open and ready seat states, and its four
  meter lines, in one cell each, so its height holds while the reader plays with it.
- **Internal since 2026-10-20.** Live and on `/links`, but no longer listed in the site nav's
  "Who it's for" (`app/(app)/_components/shell/SiteNav.tsx`) or the footer's Company column
  (`app/_shared/sections/siteFooter/footerLogic.ts`). The Pages twin's nav still lists it.
- **No fee calculator.** The design's "Where a pledge goes" split was cut (2026-10-06, Ankit); the
  lifecycle and the FAQ carry the fee and the deductibility answer instead.

### Components and files

All under `app/(standalone)/for-beneficiaries/` unless noted.

| Piece | File | Notes |
|---|---|---|
| Route, metadata, JSON-LD (breadcrumbs, FAQPage) | `page.tsx` | `PAGE_SEO.forBeneficiaries`; dark viewport; in `sitemap-static.xml` |
| Copy, every string | `_lib/content.ts` | register + pledging rules pinned by `_lib/__tests__/content.test.ts` |
| Campaign arithmetic | `_lib/campaign.ts` | pure; `_lib/__tests__/campaign.test.ts` |
| Live reads | `_lib/loaders.ts` | conversations, fans, totals; each degrades on its own |
| Sections | `_components/sections.tsx`, `beneficiaries.module.css` | server markup; site footer inside the `.dark` root |
| Islands | `HeroField.tsx`, `GatherPanel.tsx`, `CampaignSim.tsx`, `BeneficiariesPageEffects.tsx`; `lazy.tsx` | the first three load late; their first state is server markup: `GatherView.tsx`, `CampaignView.tsx` (`__tests__/CampaignView.test.tsx`) |
| Shared kit | `app/(standalone)/_audience/{fieldKit,media,format}.ts` | first consumer |
| Route exclusion | `next.config.js` (`for-beneficiaries$`), `__tests__/nextConfigUsernameRewrite.test.ts` | |

```mermaid
flowchart LR
    subgraph reads["_lib/loaders.ts (use cache, deploy)"]
      N[top nominations, one per show and guest,<br/>HEAD-checked photo + artwork] --> C[conversations]
      F[recent public voters, staff excluded] --> FA[fans]
      G[services/discovery totals] --> T[nominations + votes]
    end
    reads --> P[page.tsx, built at deploy]
    P --> H[HeroField: cause, conversations, fans]
    P --> GP[GatherPanel: example asks]
    P --> CS[CampaignSim: example, _lib/campaign.ts]
    P --> CL[Close: Cal, team address, fan row]
    P --> SF[site footer]
```

### Analytics

`forBeneficiaries.pageView`, `forBeneficiaries.bookCall` (`surface`: `header` / `header_mobile`
(signed in), `hero`, `campaign`, `close`), `forBeneficiaries.emailClicked` (`surface: close`),
`forBeneficiaries.campaignTried` (once per page view, `control`: `ask` / `rally` / `voice`). See
[analytics-events.md](../analytics-events.md).

### Trade-offs, strengths and weaknesses

- **The campaign panel is an example.** Real nominations would read stronger, but a real one may
  already carry a beneficiary (the pilot's default), and the panel would then misstate it.
- **No lead capture** until there is somewhere to send it; the sponsors page's inquiry table
  (in review) is the likely shared home.
- **Third copy of the base stylesheet** (with /for-hosts and /for-guests), until the three fold
  into `_audience` (docs/tech-debt.md).
- **Strengths:** no new table, RPC or route; every read degrades on its own; crawlers get the whole
  page as HTML; the canvas costs nothing off screen; the FAQ's fee figures cannot drift from the
  flow because they call the same function.

### Feedback & improvements

- If the pilot reaches dlogos.xyz, the Pilot tags and the hero note change in one place
  (`_lib/content.ts`), and the tests that pin them change with them.

## Working notes

### Architecture v2 (PR 11, 2026-10-10)

Tier: **deploy** (`◐`, 30 days). Shared by the five persona pages: the reads go through `services/discovery` (rankings,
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
| Frame | static | none needed | yes |
| Hero canvas (conversations, fans) | deploy | the same `<canvas>` | island props |
| "How it works" live chip (`beneficiaries-live`) | deploy | the chip as a bone | yes |
| Closing fan row (`beneficiaries-fans`) | deploy | ten hexagons over the caption | yes |

| | Before (PR 10 tip) | After |
|---|---|---|
| `next build` | `ƒ` | `◐`, 30d |
| First-load JS (raw / gzip) | 1,041 / 327 kB, 24 chunks | 1,012 / 318 kB, 23 chunks |
| Built HTML | none | 112 kB |
| First byte (browser / Googlebot / GPTBot) | — | 8 / 6 / 52 ms |
| `check:skeletons` 1440 / 390 | — | every region within 0 px; CLS 0 / 0 |


### Lazy islands (2026-10-14)

The canvas, the asks and the campaign panel load through the shared `Deferred`. Measured on local `next start` against the base (`arch/pr19-final` at d07945a8f), mobile
Lighthouse interleaved base/after, median of 3:

| | Before | After |
|---|---|---|
| First-load JS (raw / gzip) | 1,080 / 337 kB, 25 chunks | 1,040 / 323 kB, 24 chunks |
| Lighthouse (score, TBT) | 78, 40 ms | 78, 41 ms |
| `check:skeletons` 1440 / 390 | every region within 1 px; CLS 0 | every region within 1 px; CLS 0 / 0 |

HTML +4 kB gzip: the campaign panel now crosses the RSC payload as server markup.

## Tech debt

_None recorded._
