# Polls

**Status: Active (phases 1-3).** Schema, read API, permalinks, voting, the
generation pipeline and the admin tab have landed; going live is a settings flip
(`enabled: true`) and the pg_cron dispatcher ships alongside. Design + phasing:
[`docs/archive/superpowers/specs/2026-08-09-llm-trending-polls-design.md`](../../archive/superpowers/specs/2026-08-09-llm-trending-polls-design.md).
Reviewed card/strip/inline widgets live at `prototypes/polls/components/`.
The spec is deleted once the feature set is complete.
App Router versions of the index and the permalink (`/polls`, `/polls/[slug]`):
[polls-app-router.md](../../routes/polls.md).

A poll is a 2–4 option question attached to a **real platform object** — a
nomination, speaker, podcast, or (later) topic — generated daily from grounded
news about that object, categorised against `constants/categories.ts`, and
answerable by any fan.

## Design pillars

- **The subject is a foreign key, not a string.** Four nullable typed FKs +
  `num_nonnulls(...) = 1` + a generated `subject_type`. Postgres has no
  polymorphic FK, and a generic `subject_id` would let the generator write a
  subject that does not exist — the one failure this feature cannot have.
- **Subject-first, not trend-first.** Candidates are chosen by SQL from real
  momentum; the model is then asked what happened to *them* this week. No news,
  no poll. That is what makes "trending" true rather than plausible.
- **Polls do not close on a clock.** Open until a host acts, then decided with a
  receipt. No `closes_at`, no countdown copy (Ankit, round 4).
- **Every poll has a permalink.** `/polls/<slug>`, slug minted once at insert and
  never changed by an edit, so a shared link cannot rot. The permalink is what
  the share button points at, on every rendering.
- **One admin tab owns everything poll-related** — the polls themselves, the
  prompts, the settings, and the run history. Nothing lives in another tab.
- **One more section in the seeding machine.** Prompt registry → zod schema →
  ops-runner `/ai/generate` → admin write API → `WRITE_TABLE_POLICY`. No fork.
- **Polls auto-publish; admins can always intervene.** No review queue. The
  safety net is four standing powers — edit the prompt, edit the poll, show/hide,
  fix the entity links — which is why the admin surface ships in the same phase
  as the generator, not after it.
- **Every poll points at a real dLogos page.** The subject is linked by
  construction; an option naming someone we do not have is resolved through the
  existing web-people search, which verifies the X handle before creating a
  profile.

## Core components (planned)

| Piece | File |
|---|---|
| Tables | `polls`, `poll_options`, `poll_votes` (+ `polls_with_subject` read view) |
| Question shapes | `constants/pollArchetypes.ts` |
| Output schemas | `schemas/seeding/polls.ts`, `schemas/admin-ops/polls.ts` |
| Prompt keys | `polls.trending_probe`, `polls.generate` in `constants/ai_prompt_registry.ts` |
| Gemini provider | `ops-runner/src/services/llm/providers/google.ts` (google_search grounding) |
| Job | `ops-runner/src/queue/jobs/pollsGenerate.ts` via `defineBackgroundJob` |
| Settings | `app_configs.polls_generation_settings` → `services/appConfig` (`getPollsSettings`, `pollsSettings.ts`) |
| Admin | `components/admin/PollsAdminSection.tsx` — one tab, four panes: Polls / Prompts / Settings / Runs. The Prompts pane is the first UI consumer of the already-built `components/admin/seeding/promptClient.ts` |
| Permalink | `legacy/pages-router/pages/polls/[slug].tsx` (SSR, `QAPage` JSON-LD) + `polls` added to the username catch-all exclusion in `next.config.js` |
| Vote | `services/polls/db.ts` `castVote` (one transaction; refuses with `poll_no_voter`, `poll_option_mismatch`, `poll_closed`), behind `app/_shared/sections/polls/actions.ts` `votePoll` (`guard` → `callService`; `polls.voted` captured in `effects` when a vote was recorded). The Supabase stack (`queries.ts`, `castPollVote.ts`) was removed in the services sweep (2026-10-16). |
| Schedule | pg_cron → `generate_polls_batch()` → `net.http_post` → `supabase/functions/polls-generate-trigger` → ops-runner. SQL addresses the function from `app_configs.project_id`; the function holds the credential (`OPS_RUNNER_URL` / `WORKER_API_KEY` as project secrets) because pg_cron cannot. Manual "Run now" goes through the Next route and is independent. |
| Widgets | `components/polls/` (card, strip, inline) |

## Flow

```mermaid
flowchart TD
  CRON[pg_cron hourly] --> FN["generate_polls_batch()<br/>reads app_configs; returns early unless due"]
  FN -->|net.http_post| EDGE["polls-generate-trigger<br/>Edge Function holds the API key"]
  EDGE --> JOB["ops-runner<br/>POST /jobs/polls-generate"]
  JOB --> CAND["Stage 0 · SQL candidates<br/>real momentum + caps + FK in hand"]
  CAND --> PROBE["Stage 1 · Gemini + google_search<br/>what happened this week?"]
  PROBE -->|has_news false| SKIP[Skip candidate]
  PROBE -->|sources| GEN["Stage 2 · generate poll<br/>archetype + category registry"]
  GEN --> LINK["Stage 2b · resolve option entities<br/>unmatched → needs_link"]
  LINK --> WRITE["Stage 3 · admin write API<br/>WRITE_TABLE_POLICY"]
  WRITE --> OPEN[(polls status=open<br/>+ poll_options)]
  OPEN --> UI["/polls index · /polls/[slug] permalink<br/>podcast page inline · rails"]
  UI --> SHARE["useShare → the permalink"]
  OPEN -.-> ADMIN["Polls admin tab, any time:<br/>Polls · Prompts · Settings · Runs"]
  ADMIN -.-> OPEN
  UI --> VOTE["votePoll action<br/>castVote + capture in effects"]
  VOTE --> COUNTS[(poll_votes → trigger → counts)]
```

## Trade-offs

- **Four FK columns** cost a wider table and a CHECK; they buy integrity and
  cascade. Accepted.
- **Trigger-maintained counts** duplicate state that could be aggregated; the
  index renders 12 cards with percentages, so a join per card per request is the
  worse trade.
- **Cadence in `app_configs`, not in the cron expression** means the job wakes
  hourly and usually does nothing. Cheap, and it keeps scheduling editable
  without a migration.

## Feedback & improvements

Tracked in the spec's "Risks and open decisions". Carry the live ones here when
phase 1 lands, cross-referenced with [tech-debt.md](../../tech-debt.md).
