# ops-runner: architecture

Status: in production (the HTTP app and the podcast index process, `deploy.md`). This doc holds the
designs that span the app and ops-runner. The how-to is the [playbook](playbook.md), the debt is in
[tech-debt.md](tech-debt.md). First section: side effects (2026-10-30).

## Side effects

A user action's side effects (a Slack notice, in-app notifications, an X profile lookup) start in the
action's `effects` and run as one ops-runner job. **No database trigger sends anything.** The old chain
(a trigger, a SQL function, `net.http_post`, an edge function) is retired for new work and no longer
relied on: pg_net's response table (`net._http_response`) bloated, and its TTL delete took 17.6% of
the database's time.

### Design pillars

- **The call site decides.** Each writer's `effects` (CLAUDE.md §3 rule 13) chooses its side effects:
  a fan's vote sends one, a CSV import sends ONE for the whole batch, a vote that already existed sends
  none. The database only stores rows.
- **One registry, one helper, one job.** Every effect is a key in `constants/effect_registry.ts` with a
  zod payload of ids only (a person by profile id, never an X handle). The app calls one helper,
  `services/opsRunner` `submitEffect(key, payload)`. ops-runner runs one `side-effect` job
  (`defineBackgroundJob`, a durable `background_jobs` row per run) that dispatches by key.
- **Never fails the action.** `submitEffect` never throws: a refused payload or a failed submit is
  reported (`reportError`). Callers run it in `after()`. Demo mode sends nothing.
- **External sends are gated, our own rows are not.** Slack and X (Apify) calls run only when
  `EFFECTS_EXTERNAL_SENDS` says so, or, when that is unset, when `app_configs.environment` is
  `production`. In-app notifications always run. A gated step is recorded in the job's result
  (`skipped: external sends off`) and logged.
- **Handlers load by id and run the app's services.** The database work is in `services/`
  (`votes.getVoteNotices`, `notifications.notifyNewVotes`, `profiles.enrichProfileFromX`), PGlite-tested.
  ops-runner keeps only the integrations (the Slack message, the gate).

### Core components

| Piece | Files |
|---|---|
| Registry (contract file, zod only) | `constants/effect_registry.ts`: `EFFECTS`, `parseEffect`, `VOTE_EFFECT_SOURCES`, `MAX_EFFECT_SIGNATURES` |
| App helper | `services/opsRunner/client.ts` `submitEffect` → `POST /effects` |
| Route | `ops-runner/src/http/routes/effects.ts` (mounted above the generic `/jobs/:type`) |
| Job | `ops-runner/src/queue/jobs/sideEffect.ts` (`side-effect`, concurrency 2; `submitSideEffect` for in-process callers; dedupe = key + a hash of the payload) |
| Dispatcher, gate | `ops-runner/src/services/effects/{index,externalSends}.ts` |
| `vote.recorded` | `ops-runner/src/services/effects/voteRecorded.ts` over `services/votes/notices.ts` and `services/notifications/votes.ts` |
| `profile.xHandleSet` | `ops-runner/src/services/effects/profileXHandleSet.ts` over `services/profiles/xEnrich.ts` (`services/xProfiles`) |
| Tests | `constants/__tests__/effectRegistry.test.ts`, `services/opsRunner/__tests__/submitEffect.test.ts`, `services/__tests__/pglite/{voteEffects,xEnrich}.pglite.ts`, `ops-runner/src/__tests__/{effects,effectsProfileX,campaignVote}.test.ts` |

### The effects

| Key | Payload | Sent from | Does |
|---|---|---|---|
| `vote.recorded` | `{ signatureIds, source }` (`fan`, `catalyst`, `campaign`, `import`, `admin`) | `afterNewVote` (`app/_shared/votes/effects.ts`: the shared vote action, the nominate backing vote, the catalyst claim); the CSV import route (one effect for the batch); the admin bulk add (`legacy/to-port/api/v2/add-voters.ts`); ops-runner's campaign vote (in process) | In-app: the signer's NOMINATION_SIGNED row; NOMINATION_MILESTONE to every signer of the pair with a Supabase user when a signature's place on the pair is one of `app_configs.nomination_milestone_thresholds` (each threshold once, re-runs skip it). Slack (gated): the old notifier's message for one vote, one summary for a batch, posted as the bot (`CAMPAIGN_OPS_SLACK_BOT_TOKEN`) to `Channel.PODCAST_VOTES` (`constants/slackChannels.ts`) |
| `profile.xHandleSet` | `{ profileId }` | the hub's host creation (`createHostProfileAction`); the X sign-in, claim and link (pending, the merger's) | A follower count already on the row: the node type from it. Else (gated) Apify's X profile: the follower count, the node type, the empty name, bio and photo |

Writers that read X themselves send no `profile.xHandleSet`: the catalyst find-or-create (the
campaign's guest, catalyst research, the CSV import's people), web picks (`createPersonFromWeb`
stores the follower count its X check read) and the admin bulk add's nominees. ops-runner's Admin
Write cannot set `x_handle` (`PROFILE_UPDATABLE_COLUMNS`).

```mermaid
flowchart LR
  subgraph App["Next app (Vercel)"]
    A[Server Action / kept route] -->|callService| S[(service write)]
    A -->|effects, after()| H["submitEffect(key, payload)"]
  end
  subgraph Ops["ops-runner"]
    R["POST /effects"] --> J["side-effect job<br/>(background_jobs row)"]
    C[campaign vote] -->|submitSideEffect| J
    J --> D{dispatch by key}
    D --> V[vote.recorded]
    D --> X[profile.xHandleSet]
    V --> N[(notifications)]
    V -->|gate| SL[Slack bot post to Channel.PODCAST_VOTES]
    X -->|gate| AP[Apify X profile] --> P[(profiles)]
  end
  H -->|x-api-key| R
  REG[[constants/effect_registry.ts]] -.-> H
  REG -.-> R
```

### Trade-offs

- **Not durable delivery.** The in-memory queue loses a queued effect on restart (the boot reaper fails
  its row), and a submit that cannot reach ops-runner is reported, not retried. The trigger chain lost
  sends too (pg_net is fire-and-forget). `defineBackgroundJob` stays the one place to swap in a durable
  queue.
- **A writer that forgets its effect sends nothing.** The trigger covered every insert, so no writer
  could forget. Today every vote writer and every X-handle writer that does not read X is wired (above).
  A new writer must send its effect in its `effects` (playbook).
- **The vote's place on the pair** is its rank in signature-number order (legacy rows without a number
  first), counted when the job runs. The trigger counted rows at insert time. These agree unless
  signatures were deleted in between.
- **Slack: one summary per batch.** A CSV import posted one message per row before.
- **Gated by default outside production.** Testnet posts nothing to Slack and spends nothing on Apify
  unless `EFFECTS_EXTERNAL_SENDS=true`. The edge functions sent Slack only in production too, but they
  scraped X everywhere.

### Strengths and weaknesses

- Strength: no pg_net call on any vote or profile write. Every run is one `background_jobs` row with its
  outcome, so a missing notice can be found.
- Strength: X-less nominees now get milestones and the right Slack count (the old SQL keyed the count and
  the fan-out on `x_handle`).
- Weakness: in-process `defineBackgroundJob` (above). The trigger functions, the edge functions and
  `utils/slackFormatters/nominationSignature.ts` stay in place unused ([tech-debt](tech-debt.md)).
