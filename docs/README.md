# Docs index

Every doc that is maintained. A doc not listed here does not exist. Layout and rules:
[playbooks/docs.md](playbooks/docs.md). App-level architecture: [architecture.md](architecture.md).

## Shared playbooks

| Playbook | Read when you… |
|---|---|
| [playbooks/page.md](playbooks/page.md) | build or change a page, section, component, skeleton, the viewer's state, layout shift, metadata, link, image |
| [playbooks/caching.md](playbooks/caching.md) | cache anything, pick a tier, enable Cache Components, touch the app shell |
| [playbooks/services.md](playbooks/services.md) | write or change business logic, a query, a transaction, retire an RPC |
| [playbooks/actions.md](playbooks/actions.md) | add a write, a tab/sort/page swap, optimistic UI, a side effect |
| [playbooks/docs.md](playbooks/docs.md) | write or update any doc or tech-debt entry |

## Features

Each folder holds `architecture.md` (humans), `playbook.md` (agents) and `tech-debt.md`
where they exist; a large subsystem gets its own `architecture-<topic>.md`.

| Feature | Architecture | Playbook | Tech debt |
|---|---|---|---|
| Admin Hub | [architecture](features/admin-hub/architecture.md) | [playbook](features/admin-hub/playbook.md) | [debt](features/admin-hub/tech-debt.md) |
| Admin ops modal (seeding / manage) | [architecture](features/admin-ops/architecture.md) | see seeding | — |
| Analytics | [architecture](features/analytics/architecture.md), [event index](analytics-events.md) | [playbook](features/analytics/playbook.md) | [debt](features/analytics/tech-debt.md) |
| App Router parity and conformance | [register](features/app-router-parity.md) | — | gaps in the route docs |
| Porting queue (`/admin`, the Pages prototypes, their API routes; offline until ported) | [legacy/to-port/README.md](../legacy/to-port/README.md) | [page.md](playbooks/page.md) §17 | [debt](tech-debt.md) (S2, port /admin) |
| API routes and envelope | [route ledger](features/api/route-ledger.md) | [playbook](features/api/playbook.md) | [debt](features/api/tech-debt.md) |
| Auth | [architecture](features/auth/architecture.md) | [playbook](features/auth/playbook.md) | [debt](features/auth/tech-debt.md) |
| Campaign ops | [architecture](features/campaign-ops/architecture.md) | — | [debt](features/campaign-ops/tech-debt.md) |
| Champion Hub and welcomes | [architecture](features/champion-hub/architecture.md) | — | [debt](features/champion-hub/tech-debt.md) |
| Database | — | [playbook](features/database/playbook.md) | [debt](features/database/tech-debt.md) |
| Demo mode | [architecture](features/demo-mode/architecture.md) | [playbook](features/demo-mode/playbook.md) | [debt](features/demo-mode/tech-debt.md) |
| Design system | [UI sweep](features/design-system/architecture-ui-sweep.md) | [playbook](features/design-system/playbook.md) | [debt](features/design-system/tech-debt.md) |
| Feedback, inquiries and suggestions | [architecture](features/feedback/architecture.md) | — | — |
| Episodes | [architecture](features/episodes/architecture.md), [video mapping](features/episodes/architecture-video-mapping.md), [partner API](features/episodes/architecture-partner-api.md) | — | [debt](features/episodes/tech-debt.md) |
| Nominations (the pair: gate, page reads, lists, details, updates, page views, hidden pairs) | [architecture](features/nominations/architecture.md) | [services.md](playbooks/services.md) §0 | [debt](features/nominations/tech-debt.md) |
| Nominations discovery | [architecture](features/nominations-discovery/architecture.md), [catalyst research](features/nominations-discovery/architecture-catalyst-research.md) | — | [debt](features/nominations-discovery/tech-debt.md) |
| Onboarding | [architecture](features/onboarding/architecture.md) | — | [debt](features/onboarding/tech-debt.md) |
| ops-runner and worker (side effects: registry, job, gate) | [architecture](features/ops-runner/architecture.md), `deploy.md`, `CI.md` | [playbook](features/ops-runner/playbook.md) | [debt](features/ops-runner/tech-debt.md) |
| Media (nomination videos and voice, transcription, embedded media) | [architecture](features/media/architecture.md) | [services.md](playbooks/services.md) §0 | [debt](features/media/tech-debt.md) |
| Page play | [architecture](features/page-play/architecture.md) | — | [debt](features/page-play/tech-debt.md) |
| People identity (profile id + slug, never the X handle or `username`) | [architecture](features/people-identity/architecture.md), [audit](features/people-identity/audit.md) | [services.md](playbooks/services.md) §2–§3, [page.md](playbooks/page.md) §11 | [debt](tech-debt.md) (S1, people keyed by X handle) |
| Pledging (`services/pledges` + `services/boosts` on Drizzle) | [architecture](features/pledging/architecture.md), [testing guide](features/pledging/testing-guide.md), [Drizzle migration plan](features/pledging/drizzle-migration.md) | — | [debt](features/pledging/tech-debt.md) |
| Podcast hosts | [architecture](features/podcast-hosts/architecture.md) | — | [debt](features/podcast-hosts/tech-debt.md) |
| Podcast index (tracked shows, detection, transcription, speakers; `services/podcastIndex` + ops-runner's index process) | [architecture](features/podcast-index/architecture.md) | [playbook](features/podcast-index/playbook.md) | [debt](features/podcast-index/tech-debt.md) |
| Polls | [architecture](features/polls/architecture.md) | — | [debt](features/polls/tech-debt.md) |
| Seeding | [architecture](features/seeding/architecture.md) | [playbook](features/seeding/playbook.md) | [debt](features/seeding/tech-debt.md) |
| Share cards (share images) | [architecture](features/share-cards/architecture.md) | [playbook](features/share-cards/playbook.md) | [debt](features/share-cards/tech-debt.md) |
| Short links | [architecture](features/short-links/architecture.md) | — | — |
| Site footer | [architecture](features/site-footer/architecture.md) | — | — |
| Uploads (direct to Storage; the Storage migration spec) | [architecture](features/uploads/architecture.md) | — | [debt](tech-debt.md) (S1 storage policies); [media debt](features/media/tech-debt.md) (transcription waits for the bucket) |
| Votes (signatures: the vote write, lists, import) | [architecture](features/votes/architecture.md) | [services.md](playbooks/services.md) §0 | [debt](features/votes/tech-debt.md) |

## Routes

One file per page (or page group): `## Architecture`, `## Working notes`, `## Tech debt`.

| Route | Doc |
|---|---|
| `/podcasts/[slug]/guests/[xHandle]` (nomination) | [routes/nomination.md](routes/nomination.md) |
| `/podcasts/[slug]` | [routes/podcast.md](routes/podcast.md) |
| `/podcasts/[slug]/episodes/[episodeSlug]` | [routes/episode.md](routes/episode.md) |
| `/podcasts/[slug]/live`, `/podcasts/[slug]/events/[eventKey]` (+ `/responses`) | [routes/events.md](routes/events.md) |
| `/profiles/[slug]` | [routes/profile.md](routes/profile.md) |
| `/nominate` | [routes/nominate.md](routes/nominate.md) |
| `/`, fan dashboard | [routes/home.md](routes/home.md) |
| `/podcasts`, `/speakers`, `/explore`, `/nominations` | [routes/browse-indexes.md](routes/browse-indexes.md) |
| `/faq`, `/terms`, `/privacy`, `/learn/*` | [routes/content-pages.md](routes/content-pages.md) |
| `/about-us` | [routes/about-us.md](routes/about-us.md) |
| `/for-hosts` | [routes/for-hosts.md](routes/for-hosts.md) |
| `/for-guests` | [routes/for-guests.md](routes/for-guests.md) |
| `/sponsors` | [routes/sponsors.md](routes/sponsors.md) |
| `/for-beneficiaries` | [routes/for-beneficiaries.md](routes/for-beneficiaries.md) |
| `/blog`, `/blog/[slug]` | [routes/blog.md](routes/blog.md) |
| `/polls`, `/polls/[slug]` | [routes/polls.md](routes/polls.md) |
| `/notifications`, `/pledges`, settings | [routes/account-pages.md](routes/account-pages.md) |
| OAuth callbacks, `/password-login`, `/og`, `/d/[alias]` | [routes/flow-pages.md](routes/flow-pages.md) |
| `/spin` | [routes/spin.md](routes/spin.md) |
| `/swipe` | [routes/swipe.md](routes/swipe.md) |
| `/c/[identifier]` (catalyst page, the catalyst claim) | [routes/catalyst-claim.md](routes/catalyst-claim.md) |

## Cross-cutting

- [tech-debt.md](tech-debt.md): debt owned by no feature or route.
- [../supabase/functions/README.md](../supabase/functions/README.md): the edge functions, their callers and
  `verify_jwt`; the trigger → pg_net → edge function pipeline being retired.
- [analytics-events.md](analytics-events.md): every PostHog event.
- [german-copy.md](german-copy.md): the house copy register.
- `deploy.md`, `CI.md` (repo root): deployment and workflows.
- [product/](product/): product documents (PRDs, the master prompt, explainers).
- [runbooks/](runbooks/): the Resend runbooks. In-flight specs and plans go in `superpowers/`,
  `plans/` or `migrations/` and move to the archive when their feature ships.

## Archive

Not maintained; kept for measurements and history.

- [archive/2026-10-app-router-docs/](archive/2026-10-app-router-docs/): the App Router
  migration playbook, performance playbook and experiment record, caching plan, finalization
  register, v2 RPC design and nomination SSR record, folded into `playbooks/`.
- [archive/legacy/](archive/legacy/): pre-App Router guides and the 2026-02-23 audit.
- [archive/resend/](archive/resend/): the Resend sync design (deprecated and marked; removal pending).
- [archive/2026-10-shipped-plans/](archive/2026-10-shipped-plans/): shipped plans and specs (the
  petition-style nominations PRD, the profiles-consolidation surface map, the BLD-1556 plan).
