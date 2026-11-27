# dLogos

**Fans shape the podcasts they actually want to hear.** Nominate guests, vote on who should be interviewed next, suggest topics and questions, and crowdfund the conversation. Hosts see an aggregated "signal" of what their audience wants — and have the money to make it happen.

Built with Next.js 16 (App Router), Supabase, TailwindCSS, and an in-house design system. Live at **[dlogos.xyz](https://dlogos.xyz)**.

---

## Table of contents

1. [Quick start (5 minutes)](#quick-start-5-minutes)
2. [Prerequisites](#prerequisites)
3. [Environment variables](#environment-variables)
4. [Everyday commands](#everyday-commands)
5. [How the app works](#how-the-app-works)
6. [Project layout](#project-layout)
7. [Conventions you must know](#conventions-you-must-know)
8. [Database & migrations](#database--migrations)
9. [API conventions](#api-conventions)
10. [Design system (v3)](#design-system-v3)
11. [Testing](#testing)
12. [Performance notes](#performance-notes)
13. [Gotchas & institutional knowledge](#gotchas--institutional-knowledge)
14. [Branching, commits, and releases](#branching-commits-and-releases)
15. [Further reading](#further-reading)

---

## Quick start (5 minutes)

```bash
# 1. Clone & install
git clone git@github.com:dLogosOrg/dLogos.git
cd dLogos
npm install

# 2. Configure environment
cp .env.local.example .env.local   # then fill in at least the REQUIRED block

# 3. Boot the dev server
npm run dev                         # http://localhost:3000
```

Ask a team member for a dev `.env.local` dump if you just want to run against the shared dev Supabase. You can run the full app with just the four Supabase keys + `NEXT_PUBLIC_APP_URL`; most other integrations degrade gracefully (you lose that feature, not the app).

---

## Prerequisites

| Tool                   | Version                           | Why                                   |
| ---------------------- | --------------------------------- | ------------------------------------- |
| **Node.js**            | 18.17+ (Next 14 requirement)      | Runtime                               |
| **npm**                | 10+ (ships with Node)             | Package manager (lockfile is npm)     |
| **Supabase CLI**       | 2.22+                             | Local DB + migrations (`npx supabase`)|
| **GitHub CLI** (`gh`)  | latest                            | PR flow                               |

A Vercel account with read access to the `dlogos` project helps for previewing branch deploys, but is not strictly required.

---

## Environment variables

All env vars are referenced in `.env.local.example`. Three tiers:

- **Required** — Supabase keys + `NEXT_PUBLIC_APP_URL`. Without these the app won't boot.
- **Feature-gated** — Stripe (pledging), Mux (video), Elasticsearch (search), Resend (email), etc. The feature silently no-ops without them.
- **Integrations** — Airtable, Telegram, Moralis, Figma, etc. Rarely needed locally.

`.env.local` is gitignored. Never commit secrets. For preview/prod, env vars are managed in Vercel.

---

## Everyday commands

```bash
npm run dev                # Next dev server on :3000
npm run build              # Production build
npm run start              # Run the built app locally
npm run lint               # ESLint
npm run lint:fix           # ESLint + autofix
npx tsc --noEmit           # Type check (no emit)
npm run test               # Jest (unit + integration)
npm run test:watch
npm run storybook          # Storybook on :6006
npm run bundle-analyze     # Build + @next/bundle-analyzer report

# Search index (Elasticsearch)
npm run search:sync                 # Smart sync all (podcasts + speakers)
npm run search:sync:podcasts
npm run search:sync:speakers
npm run search:sync:validate
```

Testing commands are wired to Jest + Testing Library. Playwright is installed for ad-hoc browser automation.

---

## How the app works

**One-sentence model:** every "nomination" (a guest × podcast pairing) has a set of **signatures** (votes), **topics** and **questions** fans want covered, **comments**, and **pledged dollars**. That signal is surfaced to hosts and guests; when the bar is met, the episode happens.

### The signal loop

```
Fan visits a podcast page  ─┐
                            ▼
           Sees nominated guests, pledges, topics, questions
                            │
                            ▼
        Signs (= votes), adds topic/question, or pledges
                            │
                            ▼
          nomination_signatures row written
                            │
                            ▼
     Host dashboard + campaign page aggregate the signal
                            │
                            ▼
              Host says yes → episode produced
```

### Stack at a glance

| Layer           | Tech                                                                 |
| --------------- | -------------------------------------------------------------------- |
| **Framework**   | Next.js 16 (App Router) + TypeScript                                 |
| **Styling**     | TailwindCSS + Radix UI primitives + shadcn/ui (curated into `ui/`)   |
| **State**       | Server Components + Server Actions (SWR, TanStack, Zustand deprecated) |
| **Forms**       | react-hook-form + Zod                                                |
| **DB / Auth**   | Supabase (Postgres + RLS + Edge Functions) · Dynamic (wallet)        |
| **Search**      | Elasticsearch (podcasts, speakers aliases)                           |
| **Payments**    | Stripe (pledging) · 0xSplits (on-chain beneficiary splits)           |
| **Media**       | Mux (video) · Lottie (animation) · Cloudflare Images (uploads)       |
| **AI**          | OpenAI (classification, recs) · Anthropic (agent flows) · Grok       |
| **Email**       | Resend (transactional), Supabase Edge Functions for templates        |
| **Analytics**   | PostHog · Vercel Analytics                                           |
| **Hosting**     | Vercel (web) · Supabase Cloud (DB/Auth/Functions)                    |

### Auth has two tiers

- **Shallow login** — email only. Enough to sign a nomination, pledge, or comment.
- **Deep login** — email OTP, Twitter OAuth, or wallet. Required to create or edit content.

Each sign-in flow is one Server Action; the identity cookie carries the session. See [`docs/features/auth/architecture.md`](docs/features/auth/architecture.md).

---

## Project layout

The layout (`app/`, `services/`, `lib/`, `legacy/`, …) is in [`CLAUDE.md`](CLAUDE.md) §5, "Stack and layout".

---

## Conventions you must know

These are project-specific rules — read [`CLAUDE.md`](CLAUDE.md) for the full list, but the essentials:

### 1. Votes live on `nomination_signatures`

**One table is the source of truth** for guest nominations and votes: `nomination_signatures`. The legacy `podcast_nomination_votes` table is being deprecated; do **not** read/write it in new code. For more: [`docs/archive/legacy/tech-debt-2026-02-23-audit.md`](docs/archive/legacy/tech-debt-2026-02-23-audit.md).

### 2. No client data library

Server state comes from server rendering, changes go through Server Actions, list state lives in the URL. SWR, TanStack Query and Zustand are deprecated (lint errors in `app/**`): [`CLAUDE.md`](CLAUDE.md) §3 rule 8.

### 3. API responses have a fixed envelope

Every endpoint returns:

```json
{ "success": true, "error": null, "data": { ... } }
```

The type is `Envelope<T>` (`types/api.ts`). Server Actions return `ok(reply)` / `toEnvelope(e)`; a kept API route is `guardRequest` → `callService` → `toResponse` ([`CLAUDE.md`](CLAUDE.md) §3 rules 13–14, [`docs/features/api/playbook.md`](docs/features/api/playbook.md)).

### 4. Canonical `x_handle` form is lowercase, no `@`

Only the trigger on `nomination_signatures` guarantees this — other tables drift. When writing new RPCs or raw queries, normalize defensively:

```sql
LOWER(REPLACE(x_handle, '@', ''))
```

Use `formatTwitterHandle()` from `utils/utils.ts` on the client (safely handles `undefined`, strips `@`).

### 5. Topics are classified on write

User-submitted topics are auto-tagged as `"statement"` or `"question"` via `classifyTopicType()` (OpenAI `gpt-5-nano` with regex fallback). `topics.speaker_x_handle` is **nullable** — topics can be podcast-level or guest-specific.

### 6. Admin seeding tracker must stay in sync

When you add a new seedable field/section to a podcast, nomination, or speaker page, you must also:

1. Add the section to [`components/admin/seedingTracker/sections.ts`](components/admin/seedingTracker/sections.ts).
2. Add its flag to `services/seeding/overview.ts` (the page list) and `services/admin/hub/seeding.ts` (one page's checklist); no migration.
3. Include the section's `created_at` / `seeded_at` in the `GREATEST(...)` aggregate for `last_seeded_at`.

---

## Database & migrations

- Migrations live in [`supabase/migrations/`](supabase/migrations) and are applied in filename order.
- **Migrations deploy via CI/CD** — push to `main` triggers `supabase db push`. Do not apply prod DDL manually through the SQL Editor.
- Guard DDL with existence checks (`IF NOT EXISTS`, `DROP ... IF EXISTS`) because prod has drift from historical manual patches — `schema_migrations` may claim a migration ran cleanly when it didn't.
- Key RPCs (call these, don't roll your own joins):
  - `get_podcast_list(sort_by, period_days, items_per_page, current_page)`
  - `get_topics_with_stats(...)`
  - `get_podcast_nomination_votes(...)` — *deprecated name; reads from `nomination_signatures` under the hood*
  - `get_enriched_podcast_data(...)`

Full schema walk-through: [`docs/archive/legacy/DATABASE.md`](docs/archive/legacy/DATABASE.md). Supabase Edge Functions (Deno) live under [`supabase/functions/`](supabase/functions) — email senders, Slack notifiers, x-profile-fetcher.

### Podcast migration scope

The podcast migration is capped at the **top 5000** podcasts by popularity — do not attempt to backfill all 3M+ legacy entries.

---

## API conventions

- API routes live in `app/api/`, only for callers that cannot use a Server Action; retired ones are parked, unbuilt, under `legacy/` ([`docs/features/api/route-ledger.md`](docs/features/api/route-ledger.md)).
- `proxy.ts` (Next 16's name for middleware) handles password protection, gated by the `app_configs.password_protection_enabled` DB flag (`FORCE_PASSWORD_PROTECTION` env is now only an optional fallback). API routes are exempt — they handle auth themselves (`guardRequest`).
- Validate bodies with Zod (see `schemas/`).
- Images: `next/image` with a stored URL through `imageUrlOr` / `renderableImage` (`lib/images/renderable.ts`); there is no image proxy (`docs/playbooks/page.md` §9).

---

## Design system (v3)

The v3 design language uses three signature treatments — use the provided components, don't re-roll gradients inline:

| What              | Treatment                                                                              | Component                                         |
| ----------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Speakers**      | Gold gradient ring (`dld-gold1/2/3`, `p-[2px]` + inner spacer)                         | `GoldRingAvatar` from `@/components/v3`           |
| **Podcast art**   | Purple gradient border (`#a78bfa → #7c3aed → #6d28d9`, inline style on `rounded-xl`)   | `PodcastGradientBorder` from `@/components/v3`    |
| **Fans / voters** | Teal hexagon stroke (`#5eead4 / #14b8a6 / #0d9488`)                                    | `HexagonVoterAvatar` from `ui/atoms/avatars/`     |

Components follow **Atomic Design**: atoms → molecules → organisms → layouts → pages. Feature-specific components live under `components/{feature}/`, not in `ui/`.

**Storybook** is the single source of visual truth. Co-locate stories (`Component.stories.tsx`), tag with `["autodocs"]`, title as `"Atoms/Button"` or `"Organisms/Cards/SpeakerCard"`, and use Unsplash for mock images.

---

## Testing

- **Unit / integration**: Jest + Testing Library. Config: [`jest.config.js`](jest.config.js), setup: [`jest.setup.js`](jest.setup.js).
- **Mocking network**: MSW (`msw`) is installed — prefer it over hand-rolled fetch mocks.
- **Visual**: Storybook (`:6006`) is the easiest way to iterate on a component in isolation.
- **End-to-end / smoke**: Playwright is installed (`playwright`). Use against `http://localhost:3000` for UI verification when the feature is previewable.
- **Integration tests that hit the DB** must use a real (dev) database, not a mock — migration bugs have slipped past mocked tests in the past.

Run once before opening a PR:

```bash
npx tsc --noEmit
npm run lint
npm run test
npm run build           # the single highest-signal check
```

---

## Performance notes

Keep these in mind — they've all caused real regressions.

- **Podcast artwork**: always go through `PodcastImage` — it handles CORS, high-DPI fallback, and gradient chrome.
- **Twitter avatars**: call `getHighResTwitterAvatar()` — the default URL from the X API is 48×48.
- **Carousels** (Embla-based, see `components/ui/carousel.tsx`) fade in only after Embla initializes to avoid layout jitter.
- **Bundle analyzer**: `npm run bundle-analyze` — use before adding a heavy dep.

---

## Gotchas & institutional knowledge

Things that will bite you if you don't know them:

- **`podcast_nomination_votes` is deprecated.** New code reads `nomination_signatures`. Existing RPCs with the old name already delegate internally. See [`docs/archive/legacy/tech-debt-2026-02-23-audit.md`](docs/archive/legacy/tech-debt-2026-02-23-audit.md).
- **Prod DB drift.** Historical manual SQL Editor patches mean `schema_migrations` can lie. Always guard new DDL with existence checks.
- **`x_handle` canonicalization is not enforced everywhere.** Normalize with `LOWER(REPLACE(x_handle, '@', ''))` in any cross-table query.
- **Middleware + API.** The password gate (`app_configs.password_protection_enabled`, env fallback `FORCE_PASSWORD_PROTECTION`) covers the whole app but exempts `/api/*`. Don't duplicate the check inside API routes.
- **Two Supabase projects.** `nlwezarmekvpiyifvudk` (dev) and `dicjduxihmitmrniptqe` (prod) — both allowed in `next.config.js` image hosts. Point `NEXT_PUBLIC_SUPABASE_URL` at the right one.
- **Voter avatars expect `is_public: true`.** Signatures default to public but a user can opt out — filter when rendering hexagons or avatar groups.
- **Topics can be podcast-level.** `speaker_x_handle` being nullable is intentional — don't assume a topic always has a guest.
- **Slug collisions.** Podcast slugs are auto-generated; check `useSlugCollision`-style hooks before letting users pick a custom one.

---

## Branching, commits, and releases

```
feature/bld-xxx-short-desc   ─┐
    (or fix/chore/refactor)   ▼
                            develop   ← day-to-day PRs merge here
                              │
                              ▼
                             main     ← release: squash-only PR from develop
                              │
                              ▼
                 Vercel prod + CI migrations
```

- **Feature branches target `develop`**, not `main`. If a Linear ticket is attached, use the ticket's `gitBranchName` (e.g. `feature/bld-1831`).
- **Commit style**: Conventional commits — `feat(area): …`, `fix(area): …`, `refactor(area): …`. The `area` is usually the feature folder (`nomination`, `podcast`, `admin`, …).
- **Release PR `develop → main` is squash-only.** A ruleset on `main` enforces this (`allowed_merge_methods: ["squash"]`), so `main` gets one clean commit per release.
- **CI runs on PR + merge**: typecheck, lint, build, tests. Supabase `db push` runs on merge to `main`.
- **Hooks are enabled** (Husky / lint-staged style). Don't `--no-verify` unless you've been told to.

---

## Further reading

Topic-specific deep dives live under [`docs/`](docs):

| If you're working on…              | Start here                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------ |
| System architecture                | [`docs/architecture.md`](docs/architecture.md)                                     |
| API endpoints                      | [`docs/archive/legacy/API_REFERENCE.md`](docs/archive/legacy/API_REFERENCE.md) · [`API_SECURITY_MIGRATION_GUIDE.md`](docs/archive/legacy/API_SECURITY_MIGRATION_GUIDE.md) |
| Database schema                    | [`docs/archive/legacy/DATABASE.md`](docs/archive/legacy/DATABASE.md)                                             |
| Frontend conventions               | [`docs/archive/legacy/FRONTEND.md`](docs/archive/legacy/FRONTEND.md) · [`COMPONENT_MIGRATION_GUIDE.md`](docs/archive/legacy/COMPONENT_MIGRATION_GUIDE.md) |
| Auth flows                         | [`docs/archive/legacy/features/AUTHENTICATION.md`](docs/archive/legacy/features/AUTHENTICATION.md)               |
| Podcast feature surface            | [`docs/archive/legacy/features/PODCASTS.md`](docs/archive/legacy/features/PODCASTS.md)                           |
| Nominations (petition-style)       | [`docs/archive/2026-10-shipped-plans/PRD-petition-style-nominations.md`](docs/archive/2026-10-shipped-plans/PRD-petition-style-nominations.md) (archived) |
| Pledging / payments                | [`docs/features/pledging/architecture.md`](docs/features/pledging/architecture.md) · [`pledging_explained.md`](docs/product/pledging_explained.md) |
| Elasticsearch setup                | [`docs/archive/legacy/PODCASTS_INDEX_CREATION_GUIDE.md`](docs/archive/legacy/PODCASTS_INDEX_CREATION_GUIDE.md) · [`PROFILES_ELASTICSEARCH_SETUP.md`](docs/archive/legacy/PROFILES_ELASTICSEARCH_SETUP.md) |
| SEO                                | [`docs/archive/legacy/SEO_IMPLEMENTATION.md`](docs/archive/legacy/SEO_IMPLEMENTATION.md) · [`SEO_QUICK_REFERENCE.md`](docs/archive/legacy/SEO_QUICK_REFERENCE.md) |
| Image strategy                     | [`docs/archive/legacy/IMAGE_OPTIMIZATION_STRATEGY.md`](docs/archive/legacy/IMAGE_OPTIMIZATION_STRATEGY.md) |
| Feature flags                      | [`docs/archive/legacy/FEATURE_FLAGS.md`](docs/archive/legacy/FEATURE_FLAGS.md)                                   |
| Analytics                          | [`docs/archive/legacy/features/POSTHOG_ANALYTICS.md`](docs/archive/legacy/features/POSTHOG_ANALYTICS.md)         |
| Tech debt register                 | [`docs/archive/legacy/tech-debt-2026-02-23-audit.md`](docs/archive/legacy/tech-debt-2026-02-23-audit.md)                                       |

And for agents (Claude Code, Codex, etc.) working in the repo: [`CLAUDE.md`](CLAUDE.md).

---

## Help & support

- **#engineering** on Slack for day-to-day questions.
- **Supabase dashboard** — ask for an invite to the `dLogos` organization.
- **Vercel dashboard** — same; gives you preview deploy visibility.
- Found a gotcha not listed above? Please add it here — that's how this doc stays useful.
