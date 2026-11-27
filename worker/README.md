# dLogos Episode Pipeline Worker

A long-running Node.js service that processes AI pipeline jobs for podcast episodes.

## What it does

The worker polls the `episode_jobs` table via the `claim_episode_job` RPC (no direct Postgres connection required: all access goes through the Supabase JS client), priority first. It claims `breakdown` and `factcheck` only. Transcription and speaker naming run in ops-runner's podcast index process (`docs/features/podcast-index/architecture.md`), whose `speakers` job queues `breakdown` when the job's payload says `mode: full`. The **breakdown** handler chunked-reads the stored segments, calls Grok-4 in a map-reduce pass (one call per ~25 000-char chunk, then one narrow/dedup call), and writes the results to `episode_takeaways` and `episode_chapters`.

## Job lifecycle

| Status | Meaning |
|--------|---------|
| `queued` | Waiting to be picked up |
| `running` | Claimed by a worker; `started_at` + `attempts` bumped atomically |
| `done` | Completed successfully; `finished_at` set |
| `failed` | Permanently failed after `MAX_JOB_ATTEMPTS` attempts |

On failure the job is reset to `queued` (and re-claimed on the next cycle) until `attempts >= MAX_JOB_ATTEMPTS`, at which point it moves to `failed`. A partial unique index on `(episode_id, job_type) WHERE status IN ('queued','running')` enforces one live job per episode/type; inserting a duplicate silently no-ops (unique violation code `23xxx`).

## Enqueue sources

- **ops-runner's speakers job**: after it names an episode's speakers it enqueues `breakdown`, only for `mode: full` (a fan's request); the feed sweep's `transcript_only` chain stops before it.
- **The app** (`services/episodes` `queueFullProcessing`): the Admin Hub's Generate and the partner `POST /api/v2/partner/episodes/process` enqueue `transcript` (or `breakdown` when the transcript is already ready) on the on-demand lane, mode full.
- **Manual SQL**: see below.

## Environment variables

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `SUPABASE_URL` | yes | — | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | — | Service-role key; never the anon key |
| `GROK_API_KEY` | yes | — | xAI API key for Grok-4 breakdown calls |
| `POLL_INTERVAL_MS` | no | `5000` | Milliseconds between poll cycles when the queue is empty |
| `MAX_JOB_ATTEMPTS` | no | `3` | Permanent-failure threshold; job retries until `attempts >= MAX_JOB_ATTEMPTS` |

## Railway setup

1. Open the existing Railway project.
2. Click **New Service** → **GitHub Repo** → select `dLogosOrg/dLogos`.
3. Go to **Settings → Source** → set **Root Directory** to `worker`.
4. Go to **Variables** and add the variables from the table above.
   - **Staging**: use the staging Supabase project URL and service-role key pair.
   - **Production**: use the prod Supabase project URL and service-role key pair.
5. Under **Settings → Deploy**, confirm **Start Command** is `npm start` (the `railway.json` in this directory sets this automatically).
6. Set the **Deploy Branch** to `develop` for the staging service or `main` for production.
7. Trigger a manual deploy or push to the branch — Railway will run Nixpacks, install dependencies, and start the poll loop.

## Local run

```bash
cd worker
npm install

# Process one job then exit (good for smoke-testing):
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<key> \
GROK_API_KEY=<key> \
npm run once

# Poll loop (stays running):
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<key> \
GROK_API_KEY=<key> \
npm start
```

Node >= 20 is required (the worker uses `AbortSignal.timeout` and ES2022 target).

## Enqueue manually (SQL)

```sql
-- Enqueue a transcript (claimed by ops-runner's index process) that asks for the breakdown:
insert into episode_jobs (episode_id, job_type, priority, payload)
values ('<episode-uuid>', 'transcript', 80, '{"lane":"on_demand","mode":"full"}');

-- Watch job progress:
select job_type, status, attempts, error, created_at, started_at, finished_at
from episode_jobs
where episode_id = '<episode-uuid>'
order by created_at desc;
```

The partial unique index means re-inserting while a job is `queued` or `running` will return a unique-violation error and leave the existing job intact.

## Cost notes

- **Transcription** (Deepgram, publisher transcripts) is billed in ops-runner now (`pipeline_spend`; see `docs/features/podcast-index/architecture.md`).
- **Grok-4 (breakdown)**: approximately 10–14 API calls per 3-hour episode (one per ~25 000-char chunk plus one narrow/dedup call).
