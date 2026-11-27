# Debate Prototype → Topics Prototype Handoff

Written 2026-05-22, after the `/prototypes/debate` page landed on develop ([PR #1680](https://github.com/dLogosOrg/dLogos/pull/1680), fixed in [PR #1681](https://github.com/dLogosOrg/dLogos/pull/1681)).

Next up: refresh **`pages/prototypes/zeitgeist-topics.tsx`** (outer / index) and **`pages/prototypes/zeitgeist-topics/[topicId].tsx`** (inner / detail) using the same design language as the debate page. This doc captures everything you need to do that without re-discovering it.

## What the topic prototype needs to show

Per the user's brief, the inner topic page surfaces:
1. **Podcasts already talking about this topic** (real cards from `/api/v2/podcasts`).
2. **Speakers already talking about this topic** (gold-ring speaker cards).
3. **Speakers users have nominated** to talk about this topic (gold-ring + vote-counts).
4. **Podcasts users have voted on** to talk about this topic (purple-border cards + vote counts).

The outer page (`zeitgeist-topics.tsx`) is the index — a list/grid of trending topics that link into the inner page.

## Prod-build exclusion (DO THIS FIRST when iterating)

When refactoring zeitgeist-topics into the new design, rename the files to use the `.preview.tsx` extension so the v2 design ships to develop preview deploys but **not** to prod until ready:

```
pages/prototypes/zeitgeist-topics.tsx           →  zeitgeist-topics.preview.tsx
pages/prototypes/zeitgeist-topics/[topicId].tsx →  zeitgeist-topics/[topicId].preview.tsx
```

The mechanism is already wired in [`next.config.js`](../../../../next.config.js):

```js
const isVercelProduction = process.env.VERCEL_ENV === "production";
const pageExtensions = isVercelProduction
  ? ["tsx", "ts", "jsx", "js"]
  : ["tsx", "ts", "jsx", "js", "preview.tsx", "preview.ts"];
```

- Local dev: `VERCEL_ENV` undefined → preview pages build.
- Vercel preview (any branch incl develop): `VERCEL_ENV === "preview"` → preview pages build.
- Vercel prod (main): `VERCEL_ENV === "production"` → `.preview.*` skipped, no route, no bundle.

**To promote a prototype to prod:** just drop `.preview` from the filename.

## File layout convention

Mirror the debate prototype's shape:

```
pages/prototypes/zeitgeist-topics.preview.tsx              ← outer/index page
pages/prototypes/zeitgeist-topics/[topicId].preview.tsx    ← inner/detail page
prototypes/zeitgeist/components/
  index.ts          (barrel)
  types.ts          (TopicData, TopicSpeaker, TopicPodcast, etc.)
  data.ts           (mock data — 5-8 trending topics)
  TopicHero.tsx
  TopicActivityStrip.tsx
  TopicPodcastsSection.tsx
  TopicSpeakersSection.tsx
  TopicNominationsSection.tsx
  TopicVotesSection.tsx
  ... (sections per the requirements)
pages/api/v2/prototypes/<api-endpoint>.preview.ts          ← if you need a custom API
```

> Don't put implementation under `prototypes/zeitgeist-topics/` (already taken). Use `prototypes/zeitgeist/components/` or similar.

## Reusable components I built (use these as-is)

All under `prototypes/debate/components/`. Each is self-contained and works in both light + dark mode.

| File | What it does |
|------|--------------|
| `SideRingAvatar.tsx` | Speaker portrait with gradient ring — same DOM as the gold-ring pattern, just recoloured. Takes `side: "A" \| "B"`. For topics, generalize to take a `gradient` prop or use the existing `GoldRingAvatar` from `components/v3` (see CLAUDE.md). |
| `LightningIntro.tsx` | One-shot lightning strike on first paint. Pure CSS keyframes, respects `prefers-reduced-motion`. Drop inside any `<section className="relative">` to give it a "punch" intro. |
| `CountUpUsd.tsx` | `<CountUpUsd cents={X} />` — climbs from $0 to $X on viewport entry, easeOutCubic over ~1.2s. Uses IntersectionObserver. **Reuse this for vote counts, follower counts, anything climbing.** Could trivially be generalised to a non-USD `<CountUp>` — copy the file and strip the formatting. |
| `ShareDebateButton.tsx` | Radix DropdownMenu trigger with "Post on X / Copy link / Download image". Two variants (`ghost`, `chip`). Already side-tagged via `side` prop. Generalize the URL/copy for topics. |
| `FAQSection.tsx` | Accordion FAQ block. Light/dark ready. Drop in at the bottom of the page with 3-5 items. |
| `BeneficiaryModal.tsx` | Pattern for any "click pill → modal with details" interaction. |
| `CallOnHostModal.tsx` | **Likely valuable for topics** — pops on "Call on Lex/Dwarkesh/etc." with three tone chips (Friendly / Punchy / Wonky), editable preview, Post on X primary CTA. For topics, the equivalent would be "Call on @host to talk about this topic". |
| `LiveActivityStrip.tsx` | Wraps `V3ActivityFeed` (the real one from `components/podcast/v3/V3ActivityFeed.tsx`) with debate-specific items. **Copy this pattern for topics** — build a `topicActivities` array and pass it in. |
| `useActivityToaster.ts` | Periodic sonner toasts at bottom-right simulating real-time activity. Avatars come from randomuser.me (CDN-cached). |
| `toastTheme.ts` | `debateToastClassName()` returns `!bg-white !text-neutral-900 !border !border-neutral-200 !shadow-lg` in light, `!bg-[#101010] !text-white !border !border-white/10` in dark. Use this for all toasts in the new prototype so they don't end up theme-mismatched. |
| `BackersWallSection.tsx` | Top-3 amber cards (Crown badge, $ count-up) + recent feed rows with comments + anonymous silhouettes. **The pattern transfers to "top voters" or "top contributors" on a topic.** |
| `MotionInDepthSection.tsx` | Collapsible cards with `react-tweet` embed inside. Reuse for "what speakers are saying" on a topic. |

## Existing primitives in the repo to reuse (don't rebuild)

- **`components/podcast/v3/V3ActivityFeed.tsx`** — infinite scrolling chip carousel. I added an optional `verbOverrides` prop in PR #1680 — use it: `<V3ActivityFeed activities={...} verbOverrides={{ pledge: "backed", vote: "called on" }} />`.
- **`components/ui/atoms/avatars/HexagonVoterAvatar.tsx`** — teal hexagonal fan avatar. Sizes `xs|sm|md|lg|xl`. Takes `src` (auto-proxies via `getProxiedImageUrl`) + `initials` fallback. Don't roll your own.
- **`components/ui/PodcastImage.tsx`** — has its own image proxy logic; pass a real image URL or fall back to a plain `<img>` tag for prototype URLs (see the debate's `PodcastsInConsiderationSection`).
- **`components/v3/GoldRingAvatar`** (per CLAUDE.md) — gold gradient ring for speakers. The canonical primitive. My `SideRingAvatar` was a recolour fork — for topics, use `GoldRingAvatar` directly unless you need side-tinting.
- **`components/ui/dialog.tsx`** — shadcn/Radix Dialog. Forwards correctly when DOM is set up (see notes below on app-shell).
- **`components/ui/card.tsx`** — `Card` + `CardContent`. Use the same `border border-gray-200 dark:border-dld-white/10` baseline.
- **`react-tweet`** — Vercel's tweet embed. Pass `<Tweet id="..." />`. Already in `package.json`.
- **`sonner`** — pulled in app-wide via `AppLayout`. Just `toast.message(...)` / `toast.custom(...)`. The Toaster is already mounted at the app level — don't add another.

## Design system tokens used

- **Gold gradient ring** (speakers): `bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]` with inner `bg-white dark:bg-gray-950 p-[2px]`. Per CLAUDE.md.
- **Purple gradient border** (podcasts): `linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)` on a `rounded-xl p-[2px]` wrapper. Per CLAUDE.md.
- **Teal hex** (fan voters): `#5eead4` / `#14b8a6` / `#0d9488` via `HexagonVoterAvatar`. Per CLAUDE.md.
- **Amber accents** for "spotlight" callouts (the Raising-for pill, top backer cards). `border-amber-400` + `bg-amber-50` (light) / `bg-amber-400/5` (dark) gradients.
- **Side gradients** if you do a versus framing: `linear-gradient(135deg, #fb7185, #e11d48, #9f1239)` (red) / `linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)` (blue). Topics probably don't need sides — skip.
- **Body fonts**: `font-author` for serif headlines + motion text; default Tailwind sans for body.

## Light + dark mode pattern

Every prominent element gets a `dark:` variant. The page wrapper is:

```tsx
<div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
```

Common token swaps you'll need:

| Dark-only | Pair as |
|-----------|---------|
| `bg-neutral-950` | `bg-white dark:bg-neutral-950` |
| `bg-neutral-900` | `bg-neutral-50 dark:bg-neutral-900` or `bg-neutral-100` |
| `bg-neutral-900/60` | `bg-white dark:bg-neutral-900/60` |
| `text-white` | `text-neutral-900 dark:text-white` |
| `text-neutral-400` | `text-neutral-600 dark:text-neutral-400` |
| `text-neutral-600` | `text-neutral-500 dark:text-neutral-600` (semantic flip) |
| `border-neutral-800` | `border-neutral-200 dark:border-neutral-800` |
| `border-neutral-900` | `border-neutral-200 dark:border-neutral-900` |
| `bg-rose-500/10 text-rose-300` | `bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300` |

Theme is controlled by `next-themes` via the `dark` class on `<html>` — already wired by AppLayout. Don't override.

## App-shell scroll gotcha

The dlogos AppShell sets `app-shell-enabled="true"` on `<html>` and `<body>`, which applies `overflow: hidden; height: 100vh`. The real scroll container is an inner `<main className="h-screen overflow-y-auto custom-scrollbar ...">` element rendered by the shell.

What this means for you:
- `document.body.scrollHeight` returns viewport height, not page height.
- For programmatic scroll, query `document.querySelector('main')` and set `main.scrollTop`.
- Sticky elements (top bar) work — they stick inside the shell's scroll container.
- The lightning intro's full-bleed overlay needs `position: absolute; inset: 0; z-20; pointer-events-none` inside a `relative` parent — same pattern I used in `HeroSection`.

## Data sources (real, working URLs)

When you want real podcast/speaker data instead of mocks, hit these endpoints on the running dev server:

- **Podcasts** (sorted by recent votes): `GET /api/v2/podcasts?sort_by=votes_count_period&limit=8&days=30`
- **Hot nominations + handles**: `GET /api/v2/nominations/hottest?limit=20&days=30&include_nominee=true`
- **Image proxy**: `/api/v2/image-proxy?url=<encoded>` — use this for external images that aren't whitelisted in `next.config.js`.

For **fan photos**: `https://randomuser.me/api/portraits/men/{0-99}.jpg` and `women/{0-99}.jpg`. Static CDN, browser-caches naturally. Use stable indices so the same fan keeps the same face across renders.

For **speaker photos**: Wikimedia is the safest public source — grep Wikipedia article HTML for `upload.wikimedia.org/wikipedia/commons/thumb/...` URLs. Make sure they're absolute https URLs if you want them to land on Stripe checkout images.

## Stripe-checkout pattern (if topics need pledging)

The debate page added [`pages/api/v2/prototypes/debate-stake-checkout.preview.ts`](../../../pages/api/v2/prototypes/debate-stake-checkout.preview.ts). It:
- Writes **no DB rows** (prototype data has no DB-backed entities).
- Builds a Stripe Checkout session with custom `product_data.name`, `description` (with payout split spelled out), and `images` (speaker photo).
- Goes through `withApiSecurity` so it has rate-limiting + bot detection. Use the same wrapper.
- Returns `{ url }` for `window.location.href` redirect.

Copy this file structure if topics need a "pledge $X to make this conversation happen" flow.

## Worktree + dev-server setup

I left a `debate-worktree` config in the parent's `.claude/launch.json` that runs `next dev -p 3220` against the worktree's filesystem. To do the same for topics:

1. Create a worktree off `origin/develop`: `git worktree add .claude/worktrees/feature/topics-prototype -b feature/topics-prototype origin/develop`.
2. Copy `.env.local` from the parent: `cp /Users/ankit/code/dLogos/.env.local <worktree>/.env.local`.
3. Add a `topics-worktree` entry to `.claude/launch.json` using `sh -c "cd <worktree> && exec npx next dev -p 3221"` — note the `cd` is critical so node resolves modules from the worktree's `node_modules` (otherwise React duplicates and `useContext` fails).
4. `preview_start name: "topics-worktree"`.

## Two known papercuts

1. **Tone chip widths** in CallOnHostModal can wrap awkwardly on narrow viewports — fine on desktop, mobile uses a 3-col grid. Watch this when reusing.
2. **react-tweet** with theme: I noticed `data-theme="dark"` on the parent helps in dark mode, but the library mostly auto-themes. Don't fight it.

## Quick component inventory by use case

| Need | Component |
|------|-----------|
| Live activity ticker | `V3ActivityFeed` + `LiveActivityStrip` wrapper |
| Periodic toasts | `useActivityToaster()` |
| Counts that animate | `CountUpUsd` (or its `<CountUp>` siblings you build) |
| Share dropdown | `ShareDebateButton` |
| Tag-on-Twitter modal | `CallOnHostModal` (rename + adapt) |
| FAQ at bottom | `FAQSection` |
| Top-N highlight cards | Pattern in `BackersWallSection.TopBackerCard` |
| Anonymous user silhouette | `BackersWallSection.AnonymousHex` (hex-clipped neutral div + `lucide:User` icon) |
| One-shot intro animation | `LightningIntro` |
| Theme-aware toasts | `debateToastClassName()` |
| Beneficiary/details modal | `BeneficiaryModal` |
| Speaker portrait with side colour | `SideRingAvatar` (or use `GoldRingAvatar` for default gold) |

## Approach I'd take for topics

1. **Start with the inner page** (`[topicId].preview.tsx`) — that's where the real shape lives. Mirror the debate page's section flow:
   - Hero: topic name (massive serif), 1-line description, count-up of "X conversations this week" or similar.
   - LiveActivityStrip with topic-specific activities.
   - **"Talking about it now"** section — horizontal carousel of recent podcasts (purple-border cards).
   - **"Speakers in the conversation"** section — grid of gold-ring speaker cards.
   - **"Who fans want to hear"** — nominated speakers, sortable by votes, with `CountUp` on vote totals.
   - **"Where fans want it"** — voted podcasts, similarly sorted.
   - FAQ.
2. **Then the outer/index page** — grid of topic cards, each clickable to the inner. Reuse the gold-ring + purple-border idioms.
3. Use `.preview.tsx` from the start so prod stays clean.
4. Wire `V3ActivityFeed` for the live strip.
5. Steal `CountUpUsd`'s file, rename to `CountUp.tsx`, drop the `$` formatting, ship.

## Branch + PR conventions

- Branch off `origin/develop`, name like `feature/topics-prototype`.
- Worktree under `.claude/worktrees/feature/topics-prototype/`.
- Commit message style: `feat(prototype): ...` Conventional Commits with scope.
- Merge via `gh pr merge <num> --merge` (regular merge, not squash) per repo policy.
- Commit at logical phase boundaries — not every task.

## Files this prototype touched

```
NEW
  prototypes/debate/components/*                            (28 files)
  pages/prototypes/debate.preview.tsx
  pages/api/v2/prototypes/debate-stake-checkout.preview.ts
  public/faces/yann_lecun.jpg
  public/faces/dario_amodei.jpg
  docs/superpowers/specs/2026-05-21-debate-page-prototype-design.md
  docs/superpowers/plans/2026-05-21-debate-page-prototype.md

MODIFIED
  next.config.js                            (added pageExtensions gate)
  components/podcast/v3/V3ActivityFeed.tsx  (additive verbOverrides prop)
```

## URLs to remember

- Debate prototype (preview): `https://<develop-preview>.vercel.app/prototypes/debate`
- Prod: 404 (correct).
- PRs: [#1680 main feature](https://github.com/dLogosOrg/dLogos/pull/1680), [#1681 hotfix](https://github.com/dLogosOrg/dLogos/pull/1681).
- Merge commit on develop: `bb4e551f`.

Good luck. The patterns are battle-tested through 9 rounds of feedback — lean on them hard.
