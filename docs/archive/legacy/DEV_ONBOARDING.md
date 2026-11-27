# dLogos — New Developer Onboarding

_A 3-page orientation. Read this first; then keep the full **[Product Sitemap and Engineering Guide](../../Product%20Sitemap%20and%20Engineering%20Guide.md)** open as your reference, and **[CLAUDE.md](../../../CLAUDE.md)** for the rules._

---

## 1. What dLogos is, and the one mental model that matters

**dLogos gets specific guests booked onto specific podcasts by mobilizing fans.** Instead of just wishing "I'd love to hear Michael Saylor on Joe Rogan," a fan opens that guest-campaign page and **votes** (signs it), **suggests topics/questions**, **adds their voice** (a comment or recorded pitch), **shares** to recruit others, and **pledges/boosts money** toward making it happen. When enough demand builds, the team runs the campaign; when the episode ships, we ingest it and generate an **AI episode page** (transcript, summary, chapters, fact-checks, ask-the-episode) that closes the loop.

**Who uses it:** fans (shallow email-only or full accounts), speakers/KOLs (often unclaimed "reserved" profiles we scraped), podcasters, and admins (the dLogos team, gated by an `@dlogos.xyz` email — the admin side is heavily AI-assisted).

### The thing that will confuse you if nobody tells you: **parallel generations**

This codebase is mid-consolidation. Most core concepts exist in two or three generations at once. Knowing which is canonical saves you days:

| Concept | Legacy — don't extend | **Canonical — extend this** |
|---|---|---|
| A vote | `podcast_nomination_votes` table | **`nomination_signatures`** (a vote *is* a signature row) |
| A person | `reserved_profiles` (dropped) | **`profiles`** — one table for real users *and* public figures, identified by `slug`; `x_handle` is optional |
| Data fetching | SWR | **TanStack Query** (`hooks/queries/`) |
| APIs | `/api/v1/*` | **`/api/v2/*`** with the standard envelope |
| Podcast page | v1 / `PodcastPageV2` | **`V3PodcastPage`** |
| Nominate flow | `/podcasts/nominate` wizard | **Engage modal** (`EngageProvider`) opened in-context |
| Fan petitions | `/petitions/*` (hidden, noindex; DB table is literally `campaigns`) | **Guest nomination pages** |
| Notifications | v1 dropdown (dead) | **v2 `/notifications`** + Supabase realtime |

**Two phrases decode 90% of the naming confusion:** *a vote is a row in `nomination_signatures`* (UI says "vote", DB says "signature"), and *everyone — user or scraped figure — is a `profiles` row* (identified by `slug`, not by X handle).

---

## 2. The system and where the code lives

**One website, three helper services.** The Next.js app is the whole site + all `/api/*` endpoints. Around it: a search engine, a jobs server, and an episode pipeline.

| Runtime | What it is | Runs on |
|---|---|---|
| **Next.js app** (repo root) | Entire website + API (Pages Router, TypeScript, Tailwind) | Vercel — prod `dlogos.xyz` (main), staging `testnet.dlogos.xyz` (develop) |
| **Supabase** | Postgres + auth + realtime + storage + edge functions | Supabase cloud — separate prod & staging projects |
| **`ops-runner/`** | Admin writes, AI generation, email sync (request-driven backend) | A DigitalOcean droplet |
| **`worker/`** | Episode pipeline (transcript → AI breakdown → fact-check) | Railway |
| **Elasticsearch** | Podcast + speaker search | Elastic Cloud |
| **Go OG service** | Screenshots share-card pages into images | External |

External services you'll bump into: **Stripe** (pledges/boosts), **Mux** (video), **PostHog** (analytics + flags), **Resend** (email), **Deepgram** (transcription), **Apify** (X scraping), and LLMs (**OpenAI, DeepSeek, Grok, Claude** — different lanes for different jobs).

**Where things live** (top-level):

```
pages/            Every URL + pages/api/ (all HTTP endpoints)
components/       UI — ui/ (design system) + feature folders (engage/, admin/, podcast/, episode/, nomination/…)
hooks/            React hooks; hooks/queries/ = TanStack Query (the standard)
services/         Business logic callable from API routes/SSR
lib/              Server loaders (load-*.ts), pledging, blog, SEO, nomination section manifest
utils/            apiHelpers, apiSecurity, analytics, userStorage, handle helpers
constants/        Registries — analytics events, AI prompts, seed sections, Resend
schemas/          Zod validation; schemas/seeding + schemas/admin-ops are SHARED with ops-runner (zod-only)
supabase/         migrations/ (schema source of truth) + functions/ (edge functions)
ops-runner/ worker/   Standalone backend services (own package.json — never imported by the app)
docs/             architecture/ (per-feature deep dives), tech-debt.md, the full guide, CLAUDE.md at root
```

### The heartbeat: a fan casts a vote

This is the flow to understand first — everything else is a variation:

1. Fan clicks **Vote** on a nominee card → the **Engage modal** (`components/engage/EngageProvider.tsx`) opens instantly (confetti already running) and fires the signature POST in the background.
2. Not signed in? A lightweight name+email dialog (**shallow** auth) appears; completing it re-fires the vote.
3. `POST /signatures` → Zod validation → `create_nomination_signature` RPC → a row in **`nomination_signatures`** (a duplicate is caught and returned as success — idempotent) → DB trigger fans out Slack ping / confirmation email / milestone tweet.
4. The modal advances: **Comment** (type or record a pitch) → **Rally** (share, with the fan's `?ref=` invite code) → **Recommended** (more nominations). Every share goes through **one** hook (`useShare`) that shares *and* records analytics together.

Two supporting facts: **auth is two-speed** (shallow = email only, for voting/commenting; deep = full account, for creating/editing), and **data fetching** is TanStack Query for new code, SWR for legacy (don't add new SWR).

---

## 3. The rules that will bite you, and getting started

### MUST-FOLLOW conventions (these are enforced, and breaking them causes real bugs)

- **API responses use one envelope:** `{ success, data, message, error }`. Use `successResponse`/`errorResponse` from `utils/apiHelpers`. `message` is user-facing; `error` is developer-facing and must never leak internals.
- **Pick the right auth wrapper.** `withApiSecurity(requireAuth:true)` = authenticated; `withPublicReadApi` = public + rate-limited, **no auth**; `requireAdmin` = admin only. Picking the wrong one on a write endpoint is exactly how a security hole gets shipped.
- **Every external image goes through `getProxiedImageUrl`** (or `PodcastImage`). `next/image` only renders allow-listed hosts, so an un-proxied external URL throws at runtime.
- **All sharing goes through `hooks/useShare.ts`** — never hand-roll `navigator.share`/`window.open("…intent…")` (an ESLint rule flags it). It shares *and* fires the analytics event together, so counts stay honest.
- **Analytics events come from the registry** (`constants/analyticsEvents.ts` → `ANALYTICS_EVENTS`), never inline strings; register new ones in `docs/analytics-events.md` in the same change.
- **Migrations apply in timestamp order** and deploys use `--include-all`, so an out-of-order file silently misapplies. Run `npm run migrations:check-order` before any migration PR.
- **Never run SQL/migrations directly against staging or prod.** Ship a migration file → merge → CI deploys it. Validate on a Supabase preview branch.
- **Shared contract files** (`schemas/seeding/*`, `schemas/admin-ops/*`, the prompt/Resend registries) are imported verbatim by both the app and ops-runner — they may import **only `zod`**, never app code or the `@/` alias.
- **Use `nomination_signatures`, not `podcast_nomination_votes`.** Use `profiles`, not `reserved_profiles`. (See §1.)

### Get set up

```bash
npm install
npm run dev            # the app (Next.js)
npm run storybook      # component catalog on :6006
npx tsc --noEmit       # typecheck
npm test               # jest (run scoped; see gotchas)
npm run build          # production build
```

- **Branch off `develop`**, PR back to `develop`. Releases are `develop` → `main` merged with a **regular merge, never squash**.
- **`.env.local` points at staging Supabase** by team convention — a dev machine's service key can never touch prod. Only two vars are strictly required to boot: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `.env.local.example` is the annotated template.
- **Node 22** everywhere. `ops-runner/` and `worker/` are separate npm projects — `cd` into them to run/test/typecheck.

### Gotchas that waste an afternoon if you don't know them

- **Environment is decided four different ways** — browser hostname (PostHog flags only apply on `dlogos.xyz`), `VERCEL_ENV` (`.preview.tsx` prototype stripping), the `app_configs.environment` DB row (seeding guardrails, **fails safe to production**), and `NODE_ENV`. Know which one your feature depends on.
- **App CI is not fully wired yet.** On `develop` today, a PR touching only `pages/`/`components/` is gated by almost nothing (the `ci-app.yml` gate is in-flight, PR #1935). Don't assume CI caught your type/lint error — run `npx tsc --noEmit` and `npm run lint` yourself.
- **`npm test` from the root scans `worker/` and `.claude/worktrees/`** and produces phantom failures — run scoped tests until PR #1935 lands. In a git worktree, `node_modules` must be an APFS clone (`cp -Rc`), never a symlink (symlinks cause duplicate-React "No QueryClient set" phantom failures).
- **Rate limiting is per-serverless-instance** (in-memory), not global — don't rely on it as a hard guarantee.
- **"DEPRECATED" banners lie.** Several admin components (share cards, social feed) carry deprecation banners but are actively used. Verify call sites before deleting anything.
- **Prototypes** live under `pages/prototypes/` and are gated by a `.preview.tsx` filename (stripped from prod builds) or a PostHog flag. They use mock data — don't treat them as real features.

### Where to go next

- **Full detail on any subsystem** → [Product Sitemap and Engineering Guide](../../Product%20Sitemap%20and%20Engineering%20Guide.md) (every route, API, table, service, with plain-English intros).
- **The rules, in full** → [CLAUDE.md](../../../CLAUDE.md) (root).
- **Per-feature deep dives** → [docs/README.md](../../README.md) (seeding, admin-ops modal, analytics, Resend, nominations, episodes).
- **What's owed / known debt** → [docs/tech-debt.md](../../tech-debt.md).
- **Deploying & environments** → `deploy.md`; **CI workflows** → `CI.md` (both at repo root).

Welcome aboard. When in doubt: the code is the source of truth, extend the *canonical* generation (§1), and route new work through the existing chokepoints (`useShare`, `captureEvent`, `getProxiedImageUrl`, the response envelope).
