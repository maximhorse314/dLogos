# Episode Pipeline Worker Implementation Plan (Plan 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Railway-deployed worker that turns episodes into transcripts (RSS transcript tags → Deepgram ASR) and AI breakdowns (takeaways + chapters), surfaced on episode pages with an on-demand "Generate breakdown" trigger.

**Architecture:** `worker/` is a self-contained Node+TS service in the dLogos monorepo, deployed to Railway with root-directory `worker/`. It needs NO direct Postgres connection: a `claim_episode_job()` SQL function (FOR UPDATE SKIP LOCKED, SECURITY DEFINER) is called through the service-role REST client, so the worker's only credentials are `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (+ provider keys). Job chain: `transcript` → `breakdown`. Enqueue paths: feed sync (auto-process podcasts), on-demand API (any episode, fan-triggered), admin.

**Tech Stack:** Node 22 + TypeScript (tsx runtime, no build step), @supabase/supabase-js, Deepgram REST (no SDK), Grok-4 via x.ai REST (same as `episode-breakdown.ts`), Jest for unit tests (worker has its own jest config).

**Scope cuts (explicit):** Entity mentions + fact-checks + admin seeding-tracker registration = Plan 3. YouTube-caption tier of the transcript waterfall = deferred (RSS tags + Deepgram cover free + paid ends; captions are a cost optimization). `DEEPGRAM_API_KEY` does not exist yet — the Deepgram tier must fail soft ("no key configured") until the operator adds it.

**House rules:** run all commands from the worktree; `cd worker && npm test` for worker tests; migrations apply via CI on develop merge ONLY (never push manually — CI fix is PR #1808); never push branches without being asked; commits end with the Co-Authored-By line.

---

## File Structure

```
supabase/migrations/20260612200000_create_episode_pipeline_tables.sql  (new)
lib/episodes/rssParser.ts            (modify — capture <podcast:transcript> url/type)
lib/episodes/feedSync.ts             (modify — persist transcript_url, enqueue for auto-process pods)
pages/api/v2/episodes/[id]/generate.ts (new — on-demand trigger + status)
components/episode/EpisodeBreakdownSections.tsx (new — takeaways + chapters + status/generate UI)
pages/podcasts/[slug]/episodes/[episodeSlug].tsx (modify — mount breakdown sections; loader additions)
lib/episodes/loadEpisodePage.ts      (modify — include takeaways/chapters/job status)
worker/package.json, worker/tsconfig.json, worker/jest.config.js
worker/src/config.ts                 (env parsing, fail-fast)
worker/src/supabase.ts               (service-role client)
worker/src/log.ts                    (tiny leveled logger)
worker/src/queue.ts                  (claim/complete/fail via RPC, backoff)
worker/src/index.ts                  (poll loop, graceful shutdown, job registry)
worker/src/jobs/transcript.ts        (waterfall: rss tag → deepgram)
worker/src/jobs/breakdown.ts         (chunked Grok map-reduce → takeaways + chapters)
worker/src/transcripts/parse.ts      (SRT/VTT/JSON → segments, pure)
worker/src/transcripts/deepgram.ts   (REST call + response → segments, pure mapping)
worker/src/__tests__/*.test.ts       (parse, deepgram mapping, chunking)
worker/README.md                     (Railway setup, env vars, local run)
```

Reference files (read before implementing): `pages/api/v2/admin/seed-page/episode-breakdown.ts` (Grok prompts + chunking — port, don't reinvent), `lib/episodes/feedSync.ts`, `pages/api/v2/episodes/[id]/rating.ts` (API conventions), `components/episode/EpisodeReviewsSection.tsx` (section conventions), `supabase/migrations/20260610200000_create_episode_tables.sql` (style).

---

### Task 1: Pipeline migration

**Files:** Create `supabase/migrations/20260612200000_create_episode_pipeline_tables.sql`

- [ ] **Step 1:** Verify timestamp is unique and latest: `ls supabase/migrations/ | sort | tail -3` (bump if needed).

- [ ] **Step 2:** Write the migration:

```sql
-- Pipeline tables for episode AI processing (Plan 2): job queue,
-- transcript segments, takeaways, chapters. Entity/claims tables = Plan 3.

BEGIN;

CREATE TABLE IF NOT EXISTS public.episode_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  job_type text NOT NULL CHECK (job_type IN ('transcript','breakdown')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','done','failed')),
  attempts int NOT NULL DEFAULT 0,
  error text,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  started_at timestamptz,
  finished_at timestamptz
);

-- One live job per (episode, type): allows re-enqueue after done/failed,
-- prevents queue spam from repeated on-demand clicks.
CREATE UNIQUE INDEX IF NOT EXISTS idx_episode_jobs_live
  ON public.episode_jobs (episode_id, job_type)
  WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS idx_episode_jobs_claim
  ON public.episode_jobs (status, created_at) WHERE status = 'queued';

CREATE TABLE IF NOT EXISTS public.episode_transcript_segments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  idx int NOT NULL,
  start_ms int NOT NULL,
  end_ms int,
  speaker text,
  text text NOT NULL,
  UNIQUE (episode_id, idx)
);

CREATE TABLE IF NOT EXISTS public.episode_takeaways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  text text NOT NULL,
  tags text[],
  position int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_episode_takeaways_episode
  ON public.episode_takeaways (episode_id, position);

CREATE TABLE IF NOT EXISTS public.episode_chapters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  title text NOT NULL,
  start_ms int NOT NULL,
  position int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_episode_chapters_episode
  ON public.episode_chapters (episode_id, position);

-- Source URL for Podcasting-2.0 transcripts captured at feed-sync time.
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS transcript_url text,
  ADD COLUMN IF NOT EXISTS transcript_mime text;

-- Atomic claim for the worker: no raw pg connection needed.
CREATE OR REPLACE FUNCTION public.claim_episode_job(p_job_types text[])
RETURNS SETOF public.episode_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.episode_jobs j
  SET status = 'running',
      attempts = j.attempts + 1,
      started_at = timezone('utc', now())
  WHERE j.id = (
    SELECT id FROM public.episode_jobs
    WHERE status = 'queued' AND job_type = ANY(p_job_types)
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING j.*;
END;
$$;

-- Service-role only: revoke from anon/authenticated.
REVOKE EXECUTE ON FUNCTION public.claim_episode_job(text[]) FROM anon, authenticated, public;

ALTER TABLE public.episode_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_transcript_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_takeaways ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episode_chapters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "episode_jobs_public_read" ON public.episode_jobs;
CREATE POLICY "episode_jobs_public_read" ON public.episode_jobs
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "episode_segments_public_read" ON public.episode_transcript_segments;
CREATE POLICY "episode_segments_public_read" ON public.episode_transcript_segments
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "episode_takeaways_public_read" ON public.episode_takeaways;
CREATE POLICY "episode_takeaways_public_read" ON public.episode_takeaways
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "episode_chapters_public_read" ON public.episode_chapters;
CREATE POLICY "episode_chapters_public_read" ON public.episode_chapters
  FOR SELECT TO anon, authenticated USING (true);

COMMIT;
```

- [ ] **Step 3:** Commit: `git add supabase/migrations/... && git commit -m "feat(pipeline): job queue, transcript, takeaway and chapter tables"` (+ Co-Authored-By trailer).

---

### Task 2: Capture `<podcast:transcript>` in feed sync

**Files:** Modify `lib/episodes/rssParser.ts`, `lib/episodes/feedSync.ts`, `interfaces/podcast.ts` (RssEpisode); Test `__tests__/lib/episodes/rssParser.test.ts`, `__tests__/lib/episodes/feedSync.test.ts`

- [ ] **Step 1 (failing test):** extend the parser fixture's first item with `<podcast:transcript url="https://t.example/ep1.srt" type="application/srt"/>` and assert `episodes[1].transcript_url === "https://t.example/ep1.srt"` and `episodes[1].transcript_mime === "application/srt"`. Run — FAIL.
- [ ] **Step 2:** In `parseRssItem`, read the tag (remember the lowercase-selector rule documented in this file): `item.querySelector("podcast\\:transcript")?.getAttribute("url")` — verify empirically with a throwaway node script whether the namespaced selector matches or needs `"podcast\\:transcript"` lowercased, mirroring the `pubdate` lesson; prefer multiple-source pick: first transcript tag whose `type` contains `srt`/`vtt`/`json`, else the first tag. Add `transcript_url?: string; transcript_mime?: string;` to `RssEpisode`.
- [ ] **Step 3:** In `feedSync.ts`, persist `transcript_url`/`transcript_mime` in the upsert row. Add a feedSync test asserting the upserted row carries them.
- [ ] **Step 4:** Run `npm test -- __tests__/lib/episodes/` — all green. Commit.

---

### Task 3: Worker scaffold

**Files:** Create `worker/package.json`, `worker/tsconfig.json`, `worker/jest.config.js`, `worker/src/config.ts`, `worker/src/log.ts`, `worker/src/supabase.ts`, `worker/src/queue.ts`, `worker/src/index.ts`

- [ ] **Step 1:** `worker/package.json`:

```json
{
  "name": "dlogos-episode-worker",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "tsx src/index.ts",
    "once": "tsx src/index.ts --once",
    "test": "jest",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.45.0",
    "tsx": "^4.19.0"
  },
  "devDependencies": {
    "@types/jest": "^29.5.12",
    "@types/node": "^22.5.0",
    "jest": "^29.7.0",
    "ts-jest": "^29.2.5",
    "typescript": "^5.5.4"
  }
}
```

`tsconfig.json`: `"module": "ESNext", "moduleResolution": "bundler", "target": "ES2022", "strict": true, "types": ["node", "jest"]`. `jest.config.js`: ts-jest ESM preset (or `transform` with ts-jest + `extensionsToTreatAsEsm`) — if ESM-jest friction appears, switching the worker to CJS (`"type": "commonjs"`, plain ts-jest) is an acceptable simplification; note it in the report.

- [ ] **Step 2:** `worker/src/config.ts` — fail-fast env parsing:

```typescript
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

export const config = {
  supabaseUrl: required("SUPABASE_URL"),
  supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
  grokApiKey: required("GROK_API_KEY"),
  deepgramApiKey: process.env.DEEPGRAM_API_KEY ?? null, // soft: tier skipped when absent
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 5000),
  maxAttempts: Number(process.env.MAX_JOB_ATTEMPTS ?? 3),
};
```

- [ ] **Step 3:** `worker/src/log.ts` (leveled console JSON-ish logger: `log.info/warn/error(msg, meta?)`), `worker/src/supabase.ts` (`createClient(config.supabaseUrl, config.supabaseServiceRoleKey, { auth: { persistSession: false } })`).

- [ ] **Step 4:** `worker/src/queue.ts`:

```typescript
import { supabase } from "./supabase";
import { config } from "./config";
import { log } from "./log";

export interface EpisodeJob {
  id: string;
  episode_id: string;
  job_type: "transcript" | "breakdown";
  attempts: number;
  payload: Record<string, unknown> | null;
}

export async function claimJob(jobTypes: string[]): Promise<EpisodeJob | null> {
  const { data, error } = await supabase.rpc("claim_episode_job", {
    p_job_types: jobTypes,
  });
  if (error) {
    log.error("claim_episode_job failed", { error });
    return null;
  }
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  return (rows[0] as EpisodeJob) ?? null;
}

export async function completeJob(id: string): Promise<void> {
  await supabase
    .from("episode_jobs")
    .update({ status: "done", finished_at: new Date().toISOString(), error: null })
    .eq("id", id);
}

export async function failJob(job: EpisodeJob, err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  // Retry by re-queueing until attempts exhausted; claim bumps attempts.
  const status = job.attempts >= config.maxAttempts ? "failed" : "queued";
  await supabase
    .from("episode_jobs")
    .update({ status, error: message, finished_at: status === "failed" ? new Date().toISOString() : null })
    .eq("id", job.id);
  log.warn(`job ${status}`, { id: job.id, type: job.job_type, attempts: job.attempts, message });
}

export async function enqueueJob(
  episodeId: string,
  jobType: "transcript" | "breakdown"
): Promise<void> {
  // Partial unique index (episode_id, job_type) WHERE queued/running makes
  // this a no-op when a live job already exists.
  const { error } = await supabase
    .from("episode_jobs")
    .insert({ episode_id: episodeId, job_type: jobType });
  if (error && !`${error.code}`.startsWith("23")) {
    // 23505 unique violation = already queued — fine. Anything else: surface.
    log.error("enqueue failed", { episodeId, jobType, error });
  }
}
```

- [ ] **Step 5:** `worker/src/index.ts` — poll loop:

```typescript
import { claimJob, completeJob, failJob } from "./queue";
import { runTranscriptJob } from "./jobs/transcript";
import { runBreakdownJob } from "./jobs/breakdown";
import { config } from "./config";
import { log } from "./log";

const HANDLERS = {
  transcript: runTranscriptJob,
  breakdown: runBreakdownJob,
} as const;

const once = process.argv.includes("--once");
let shuttingDown = false;
process.on("SIGTERM", () => { shuttingDown = true; });
process.on("SIGINT", () => { shuttingDown = true; });

async function tick(): Promise<boolean> {
  const job = await claimJob(Object.keys(HANDLERS));
  if (!job) return false;
  log.info("claimed", { id: job.id, type: job.job_type, episode: job.episode_id });
  try {
    await HANDLERS[job.job_type](job);
    await completeJob(job.id);
    log.info("done", { id: job.id, type: job.job_type });
  } catch (err) {
    await failJob(job, err);
  }
  return true;
}

async function main() {
  log.info("episode worker up", { poll: config.pollIntervalMs, deepgram: !!config.deepgramApiKey });
  do {
    const worked = await tick();
    if (once && !worked) break;
    if (!worked) await new Promise((r) => setTimeout(r, config.pollIntervalMs));
  } while (!shuttingDown);
  log.info("worker exiting");
}

void main();
```

(`runTranscriptJob`/`runBreakdownJob` are stubs throwing "not implemented" until Tasks 5–6 — create `worker/src/jobs/transcript.ts` and `worker/src/jobs/breakdown.ts` with the typed signatures now so this compiles.)

- [ ] **Step 6:** `cd worker && npm install && npm run typecheck` — clean. Commit (include `worker/package-lock.json`).

---

### Task 4: Transcript format parsers (pure, TDD)

**Files:** Create `worker/src/transcripts/parse.ts`; Test `worker/src/__tests__/parse.test.ts`

- [ ] **Step 1 (failing tests):** cover: SRT block parsing (`1\n00:00:01,000 --> 00:00:04,500\nHello world\n\n` → `{idx:0, start_ms:1000, end_ms:4500, text:"Hello world"}`); VTT (`WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nHello`); Podcasting-2.0 JSON (`{"segments":[{"startTime":1.0,"endTime":4.5,"speaker":"Lex","body":"Hello"}]}`); format detection by mime + content sniff (`detectTranscriptFormat`); merging consecutive cues into ≥~25-word segments is OUT of scope (store cues as-is).
- [ ] **Step 2:** Implement:

```typescript
export interface TranscriptSegment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  text: string;
}

export function detectTranscriptFormat(mime: string | null, content: string):
  "srt" | "vtt" | "json" | null { /* mime first, then sniff: WEBVTT header, leading '{', --> with comma timestamps */ }

export function parseSrt(content: string): TranscriptSegment[] { ... }
export function parseVtt(content: string): TranscriptSegment[] { ... }
export function parseTranscriptJson(content: string): TranscriptSegment[] { ... }
export function parseTranscript(mime: string | null, content: string): TranscriptSegment[] {
  const fmt = detectTranscriptFormat(mime, content);
  if (!fmt) throw new Error("Unknown transcript format");
  return { srt: parseSrt, vtt: parseVtt, json: parseTranscriptJson }[fmt](content);
}
```

Timestamp helpers parse both `00:00:01,000` (SRT) and `00:00:01.000` (VTT). JSON path: accept both `segments[]` (`startTime`/`endTime` seconds, `speaker`, `body`) and fall back to throwing on unknown shapes. Skip empty-text cues; strip speaker prefixes like `Lex: ` into the speaker field when present at line start (`^([A-Z][\w .']{1,30}):\s`).

- [ ] **Step 3:** `cd worker && npm test` — green. Commit.

---

### Task 5: Transcript job (waterfall: RSS tag → Deepgram)

**Files:** Create `worker/src/jobs/transcript.ts`, `worker/src/transcripts/deepgram.ts`; Test `worker/src/__tests__/deepgram.test.ts`

- [ ] **Step 1:** `deepgram.ts` — pure mapping + thin fetch:

```typescript
import type { TranscriptSegment } from "./parse";

// Maps a Deepgram prerecorded response (paragraphs mode) to segments.
export function mapDeepgramResponse(body: any): TranscriptSegment[] {
  const paragraphs =
    body?.results?.channels?.[0]?.alternatives?.[0]?.paragraphs?.paragraphs;
  if (!Array.isArray(paragraphs)) throw new Error("Unexpected Deepgram response shape");
  return paragraphs.map((p: any, i: number) => ({
    idx: i,
    start_ms: Math.round((p.start ?? 0) * 1000),
    end_ms: p.end != null ? Math.round(p.end * 1000) : null,
    speaker: p.speaker != null ? `Speaker ${p.speaker}` : null,
    text: (p.sentences ?? []).map((s: any) => s.text).join(" ").trim(),
  })).filter((s: TranscriptSegment) => s.text);
}

export async function transcribeWithDeepgram(
  audioUrl: string,
  apiKey: string
): Promise<TranscriptSegment[]> {
  const params = new URLSearchParams({
    model: "nova-3", diarize: "true", smart_format: "true", paragraphs: "true",
  });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url: audioUrl }),
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return mapDeepgramResponse(await res.json());
}
```

Test `mapDeepgramResponse` with an inline fixture (2 paragraphs, speakers 0/1) + the unexpected-shape throw. Do NOT test the network call.

- [ ] **Step 2:** `worker/src/jobs/transcript.ts`:

```typescript
import { supabase } from "../supabase";
import { config } from "../config";
import { log } from "../log";
import { parseTranscript, type TranscriptSegment } from "../transcripts/parse";
import { transcribeWithDeepgram } from "../transcripts/deepgram";
import { enqueueJob, type EpisodeJob } from "../queue";

export async function runTranscriptJob(job: EpisodeJob): Promise<void> {
  const { data: episode, error } = await supabase
    .from("episodes")
    .select("id, audio_url, transcript_url, transcript_mime, transcript_status")
    .eq("id", job.episode_id)
    .single();
  if (error || !episode) throw new Error(`episode not found: ${job.episode_id}`);

  let segments: TranscriptSegment[] | null = null;
  let source: "rss" | "asr" | null = null;

  // Tier 1: publisher transcript from the RSS <podcast:transcript> tag.
  if (episode.transcript_url) {
    try {
      const res = await fetch(episode.transcript_url, { signal: AbortSignal.timeout(15000) });
      if (res.ok) {
        segments = parseTranscript(episode.transcript_mime, await res.text());
        source = "rss";
      }
    } catch (e) {
      log.warn("rss transcript tier failed, falling through", { episode: episode.id, e: String(e) });
    }
  }

  // Tier 2 (ASR): Deepgram, URL-based — only when a key is configured.
  if (!segments?.length && episode.audio_url) {
    if (!config.deepgramApiKey) {
      throw new Error("No publisher transcript and DEEPGRAM_API_KEY not configured");
    }
    segments = await transcribeWithDeepgram(episode.audio_url, config.deepgramApiKey);
    source = "asr";
  }
  if (!segments?.length) throw new Error("No transcript source available (no transcript_url, no audio_url)");

  // Replace-then-insert keeps reruns idempotent.
  await supabase.from("episode_transcript_segments").delete().eq("episode_id", episode.id);
  const rows = segments.map((s) => ({ ...s, episode_id: episode.id }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error: insErr } = await supabase
      .from("episode_transcript_segments")
      .insert(rows.slice(i, i + 500));
    if (insErr) throw insErr;
  }

  await supabase
    .from("episodes")
    .update({ transcript_status: "ready", transcript_source: source })
    .eq("id", episode.id);

  await enqueueJob(episode.id, "breakdown");
  log.info("transcript stored", { episode: episode.id, source, segments: rows.length });
}
```

Also: on TERMINAL failure the queue marks the job failed — `failJob` in `queue.ts` must additionally set `episodes.transcript_status = 'failed'` when a transcript job exhausts attempts (add that there, guarded by `job.job_type === "transcript"`).

- [ ] **Step 3:** `cd worker && npm test && npm run typecheck` — green. Commit.

---

### Task 6: Breakdown job (takeaways + chapters)

**Files:** Create `worker/src/jobs/breakdown.ts`, `worker/src/jobs/grok.ts`; Test `worker/src/__tests__/chunking.test.ts`

Port the chunked map-reduce from `pages/api/v2/admin/seed-page/episode-breakdown.ts` (READ IT FIRST — reuse its prompt voice/criteria verbatim where applicable), with two changes: input = stored segments (each chunk keeps its time range), output additionally includes chapters.

- [ ] **Step 1:** `grok.ts` — thin client:

```typescript
import { config } from "../config";

export async function grokJson(prompt: string): Promise<any> {
  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.grokApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "grok-4", messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Grok ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  const raw = body.choices?.[0]?.message?.content?.trim();
  if (!raw) throw new Error("Empty Grok response");
  return JSON.parse(raw.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, ""));
}
```

- [ ] **Step 2:** `breakdown.ts`. Pure helper `chunkSegments(segments, maxChars=25000)` returns `{ text, startMs, endMs }[]` where `text` lines are `[h:mm:ss] (Speaker) sentence` — TDD this helper (chunking respects segment boundaries, carries time ranges). Job flow:
  1. Load segments ordered by idx; throw if none.
  2. Per chunk, prompt for `{ "insight": {text, tags[]}, "question": {text}, "chapters": [{title, start_hms}] }` — chapters are "2–4 topical chapter boundaries within THIS chunk, start_hms copied exactly from a [h:mm:ss] marker in the text". Tag vocabulary: import `CATEGORY_LABELS` is app-side — copy the label list into `worker/src/jobs/categories.ts` with a comment pointing at `constants/categories.ts` as the source of truth.
  3. Narrow step (single Grok call): pick best 3–5 insights and a clean ≤12-chapter list (dedupe near-duplicates, keep chronological).
  4. Persist: delete-then-insert `episode_takeaways` (text, tags, position) and `episode_chapters` (title, start_ms parsed from start_hms via a tested helper, position). 
  5. Concurrency: process chunks sequentially (worker simplicity > latency; one episode at a time).
- [ ] **Step 3:** `cd worker && npm test && npm run typecheck` — green. Commit.

---

### Task 7: Enqueue paths (app side)

**Files:** Modify `lib/episodes/feedSync.ts`; Create `pages/api/v2/episodes/[id]/generate.ts`

- [ ] **Step 1:** feedSync: after a successful upsert, when the podcast has `episode_auto_process = true`, insert `transcript` jobs for rows whose episode `transcript_status = 'none'` — sync targets need `episode_auto_process` in the select; insert via the same service-role client: `insert(jobs)` with `onConflict` ignore is NOT available for partial unique indexes through PostgREST upsert — use plain insert per episode and swallow 23505s (mirror `enqueueJob` semantics). Extend the feedSync fake-supabase test to assert jobs are inserted for an auto-process podcast and NOT inserted otherwise.
- [ ] **Step 2:** `generate.ts` (on-demand trigger; the fan-facing "Generate breakdown" button):
  - POST, `withApiSecurity`, rate limit 5/min, auth required (shallow login is fine — same `getAllAuthUserProfileId` guard as rating.ts).
  - Validates episode exists (404), then inserts a `transcript` job (swallow 23505 → 200 `{queued: true, already: true}`).
  - GET (public, 60/min): returns `{ transcript_status, has_breakdown: bool, jobs: [{job_type, status, error}] }` for the episode (latest job per type) — the page polls this.
- [ ] **Step 3:** Lint both; `npm test -- __tests__/lib/episodes/feedSync.test.ts`; commit.

---

### Task 8: Page UI — takeaways, chapters, generate button

**Files:** Modify `lib/episodes/loadEpisodePage.ts`, `pages/podcasts/[slug]/episodes/[episodeSlug].tsx`; Create `components/episode/EpisodeBreakdownSections.tsx`

- [ ] **Step 1:** Loader: also select takeaways (`episode_takeaways` by position) and chapters (`episode_chapters` by position) into `EpisodePageData` (`takeaways: {text, tags, position}[]`, `chapters: {title, start_ms, position}[]`).
- [ ] **Step 2:** `EpisodeBreakdownSections.tsx` (client component, gets initial data via props):
  - **Takeaways section** (`id="takeaways"`, `V3SectionHeader title="Key takeaways"`): violet-chip tags + takeaway text in GlassCards.
  - **Chapters section** (`id="chapters"`): rows of `formatMs(start_ms)` (monospace violet, click → `seekTo(start_ms/1000)`) + title.
  - **Empty/processing state** (rendered in the right rail instead when no takeaways exist): "Generate breakdown" button → POST `/api/v2/episodes/{id}/generate` via `episodeApiFetch` (auth-gated with `AuthenticationDialog`, mirroring `RateThisEpisode`); then poll GET every 5s (SWR `refreshInterval` while a job is queued/running) showing "Brewing — transcripts take a few minutes…"; on `has_breakdown` flip, `router.replace(router.asPath)` to refresh SSR props (or fetch sections client-side — pick the simpler, document choice).
- [ ] **Step 3:** Mount in the page: takeaways + chapters at the TOP of the left column (above reviews); generate-state card in the right rail above the rating card. Lint + scoped tsc; commit.

---

### Task 9: Railway deployment + README + staging smoke run

**Files:** Create `worker/README.md`, `worker/railway.json`

- [ ] **Step 1:** `worker/railway.json`:

```json
{
  "$schema": "https://railway.app/railway.schema.json",
  "build": { "builder": "NIXPACKS" },
  "deploy": { "startCommand": "npm start", "restartPolicyType": "ON_FAILURE", "restartPolicyMaxRetries": 10 }
}
```

- [ ] **Step 2:** `worker/README.md` — document: purpose + job table; required env vars (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROK_API_KEY`, optional `DEEPGRAM_API_KEY`, `POLL_INTERVAL_MS`); Railway setup (new service in the existing Railway project → GitHub repo `dLogosOrg/dLogos` → Settings → Root Directory `worker/` → add env vars → deploy from `develop`); local run against staging: `cd worker && SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... GROK_API_KEY=... npm run once` (one job then exit); how to enqueue manually (SQL snippet inserting a transcript job).
- [ ] **Step 3:** Smoke run locally against STAGING (requires Task-1 migration applied via CI — do not run before): pick an episode with `transcript_url` set (or any with audio + Deepgram key), insert a job, `npm run once`, verify segments/takeaways/chapters rows landed and the page shows them at `localhost:3210`. Record results.
- [ ] **Step 4:** Commit.

---

### Task 10: Final verification

- [ ] `cd worker && npm test && npm run typecheck` — green.
- [ ] App side: `npm test -- __tests__/lib/episodes/ __tests__/schemas/episode.test.ts` + `npx tsc --noEmit` + scoped eslint on touched app files — green.
- [ ] Boot `npx next dev -p 3210`, verify episode page renders with (a) no breakdown → Generate card, (b) seeded breakdown → takeaways + chapters sections seek the player.
- [ ] Final whole-plan review subagent (integration seams: enqueue→claim→chain→display; idempotent reruns; RLS on new tables; Deepgram-absent soft behavior).

## Out of scope (Plan 3)

Entity mentions + hover cards + nominate CTA; multi-model fact-checks (Claude + GPT consensus); admin seeding-tracker registration; YouTube-caption tier; scheduled feed_sync via worker (lazy + admin sync remain the only sync paths for now); chat-with-episode.
