# Transcript Speaker Identification — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace generic diarization labels ("Speaker 0/1/2") in episode transcripts with real full names ("Joe Rogan", "Aravind Srinivas") via one cheap LLM call over episode metadata + the first ~10 minutes of transcript.

**Architecture:** A shared `identifySpeakers(episodeId)` step in the worker runs at the tail of the transcript job (best-effort) and as a standalone `speakers` job type (for backfilling already-transcribed episodes). It UPDATEs `episode_transcript_segments.speaker` in place — so the transcript UI, ask-the-episode context, and breakdown/factcheck prompts all inherit real names with zero render-time mapping — and stores the audit map on `episodes.speaker_map`.

**Tech Stack:** worker (Node 22 + tsx + jest, Railway), `llmJson` from `worker/src/jobs/llm.ts` (DeepSeek primary), one Supabase migration. No app-side code changes.

## Global Constraints

- **Branch:** new branch off latest `origin/develop` (e.g. `feature/transcript-speaker-id`); PR targets `develop`. Never push until asked.
- **Migrations:** the new file must sort after the develop head `20260702160000_episode_jobs_allow_factcheck.sql` — use `20260702170000`. Run `npm run migrations:check-order` after committing. Never apply DDL manually.
- **HARD-WON LESSON (PR #1924, same day):** a new `episode_jobs.job_type` value needs BOTH the TS union AND the DB CHECK constraint widened — the CHECK now has the known name `episode_jobs_job_type_check` (created by migration `20260702160000`). `enqueueJob` now surfaces all non-23505 errors, so a missed CHECK will at least log loudly.
- **Worker discipline:** TDD for pure helpers; run everything from inside `worker/` (`npx jest && npm run typecheck`); all 105 existing tests stay green; no new deps; `worker/package-lock.json` untouched. Best-effort side-steps never fail their parent job.
- **LLM:** use `llmJson` (provider-agnostic). Prompt must demand strict JSON. Never trust the reply: validate labels against known labels, gate on confidence, sanity-check names.
- **Docs:** update `docs/features/episodes/architecture.md` (pipeline description + Mermaid gains the speakers step) and register any deferred items in `docs/tech-debt.md`, same PR.
- **Worktree tooling:** this worktree symlinks the main checkout's node_modules; worker has its own. App tsc (only needed if app files change — none planned): `/Users/ankit/code/dLogos/node_modules/.bin/tsc --noEmit -p .`.

---

### Task 1: Migration — `speakers` job type + `episodes.speaker_map`

**Files:**
- Create: `supabase/migrations/20260702170000_transcript_speaker_id.sql`

**Interfaces:**
- Produces: `episode_jobs.job_type` accepts `'speakers'`; `episodes.speaker_map` (jsonb, nullable) + `episodes.speakers_identified_at` (timestamptz, nullable).

- [ ] **Step 1: Write the migration**

```sql
-- Transcript speaker identification: a new 'speakers' worker job type +
-- an audit map on episodes. The worker rewrites generic diarization labels
-- ("Speaker 0") in episode_transcript_segments.speaker to real full names;
-- speaker_map records {label -> name} as applied.
--
-- The CHECK was normalized to a known name by 20260702160000 — widen it.
ALTER TABLE public.episode_jobs DROP CONSTRAINT IF EXISTS episode_jobs_job_type_check;
ALTER TABLE public.episode_jobs
  ADD CONSTRAINT episode_jobs_job_type_check
  CHECK (job_type IN ('transcript', 'breakdown', 'factcheck', 'speakers'));

ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS speaker_map jsonb,
  ADD COLUMN IF NOT EXISTS speakers_identified_at timestamptz;
```

- [ ] **Step 2: Commit + order check**

```bash
git add supabase/migrations/20260702170000_transcript_speaker_id.sql
git commit -m "feat(worker): migration — speakers job type + episodes.speaker_map"
npm run migrations:check-order
```
Expected: `✅ 1 new migration(s) all sort after base head (20260702160000)`.

### Task 2: Worker — `identifySpeakers` core (TDD) + job wiring

**Files:**
- Create: `worker/src/jobs/speakers.ts`
- Modify: `worker/src/jobs/transcript.ts` (tail call, best-effort)
- Modify: `worker/src/queue.ts` (`job_type` unions gain `"speakers"`)
- Modify: `worker/src/index.ts` (HANDLERS gains `speakers: runSpeakersJob`; claim list derives from `Object.keys(HANDLERS)` — verify, it already does since the factcheck task)
- Test: `worker/src/__tests__/speakerId.test.ts`

**Interfaces:**
- Consumes: `llmJson` (`./llm`), `loadSegments` (`./segments`), `formatHms` (`./breakdownHelpers`), `supabase` (`../supabase`), `EpisodeJob` (`../queue`).
- Produces: `identifySpeakers(episodeId: string): Promise<void>` (shared core), `runSpeakersJob(job: EpisodeJob)` (handler), pure exports `genericLabels(segments)`, `buildSpeakerWindow(segments, labels)`, `parseSpeakerMap(raw, knownLabels)`.

- [ ] **Step 1: Write the failing tests**

```ts
// worker/src/__tests__/speakerId.test.ts
import { genericLabels, buildSpeakerWindow, parseSpeakerMap } from "../jobs/speakers";

const seg = (start: number, speaker: string | null, text = "hello there") => ({
  start_ms: start, end_ms: start + 4000, speaker, text,
});

describe("genericLabels", () => {
  it("returns the distinct generic Speaker-N labels", () => {
    const labels = genericLabels([seg(0, "Speaker 0"), seg(4, "Speaker 1"), seg(8, "Speaker 0")]);
    expect([...labels].sort()).toEqual(["Speaker 0", "Speaker 1"]);
  });
  it("is empty when labels are already real names (RSS transcripts) or null", () => {
    expect(genericLabels([seg(0, "Joe Rogan"), seg(4, null)]).size).toBe(0);
  });
  it("matches case/space variants (speaker 2, SPEAKER_3)", () => {
    expect(genericLabels([seg(0, "speaker 2"), seg(4, "SPEAKER_3")]).size).toBe(2);
  });
});

describe("buildSpeakerWindow", () => {
  const TEN_MIN = 10 * 60 * 1000;
  it("keeps only the first 10 minutes when 2 speakers both appear there", () => {
    const segments = [seg(0, "Speaker 0"), seg(5000, "Speaker 1"), seg(TEN_MIN + 1, "Speaker 0", "late")];
    const w = buildSpeakerWindow(segments, new Set(["Speaker 0", "Speaker 1"]));
    expect(w.text).not.toContain("late");
  });
  it("extends to 20 minutes when a known label is missing from the first 10", () => {
    const segments = [seg(0, "Speaker 0"), seg(TEN_MIN + 1, "Speaker 1", "i arrive late")];
    const w = buildSpeakerWindow(segments, new Set(["Speaker 0", "Speaker 1"]));
    expect(w.text).toContain("i arrive late");
  });
  it("extends to 20 minutes when more than 2 speakers", () => {
    const segments = [seg(0, "Speaker 0"), seg(1000, "Speaker 1"), seg(2000, "Speaker 2"),
      seg(TEN_MIN + 1, "Speaker 2", "third voice again")];
    const w = buildSpeakerWindow(segments, new Set(["Speaker 0", "Speaker 1", "Speaker 2"]));
    expect(w.text).toContain("third voice again");
  });
  it("caps the window at 25000 chars", () => {
    const segments = Array.from({ length: 500 }, (_, i) => seg(i * 1000, "Speaker 0", "x".repeat(100)));
    expect(buildSpeakerWindow(segments, new Set(["Speaker 0"])).text.length).toBeLessThanOrEqual(25_000);
  });
});

describe("parseSpeakerMap", () => {
  const known = new Set(["Speaker 0", "Speaker 1"]);
  it("keeps high/medium-confidence names for known labels", () => {
    const map = parseSpeakerMap({ speakers: [
      { label: "Speaker 0", full_name: "Joe Rogan", confidence: "high" },
      { label: "Speaker 1", full_name: "Aravind Srinivas", confidence: "medium" },
    ]}, known);
    expect(map).toEqual({ "Speaker 0": "Joe Rogan", "Speaker 1": "Aravind Srinivas" });
  });
  it("drops low confidence, unknown labels, junk names, and label echoes", () => {
    const map = parseSpeakerMap({ speakers: [
      { label: "Speaker 0", full_name: "Maybe Someone", confidence: "low" },
      { label: "Speaker 9", full_name: "Joe Rogan", confidence: "high" },
      { label: "Speaker 1", full_name: "Speaker 1", confidence: "high" },
      { label: "Speaker 1", full_name: "the host", confidence: "high" },
      { label: "Speaker 1", full_name: "", confidence: "high" },
    ]}, known);
    expect(map).toEqual({});
  });
  it("returns {} on malformed replies", () => {
    expect(parseSpeakerMap(null, known)).toEqual({});
    expect(parseSpeakerMap({ speakers: "nope" }, known)).toEqual({});
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
cd worker && npx jest speakerId
```
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `worker/src/jobs/speakers.ts`**

```ts
/**
 * Speaker identification — one LLM call over episode metadata + the opening
 * of the transcript maps generic diarization labels ("Speaker 0") to real
 * full names, then rewrites episode_transcript_segments.speaker in place.
 * Every downstream consumer (transcript UI, ask context, breakdown/factcheck
 * chunks) reads the speaker column verbatim, so they all inherit real names.
 *
 * Runs best-effort at the end of the transcript job, and standalone via the
 * 'speakers' job type (backfill for already-transcribed episodes).
 */
import { supabase } from "../supabase";
import { log } from "../log";
import { llmJson } from "./llm";
import { loadSegments } from "./segments";
import { formatHms } from "./breakdownHelpers";
import type { EpisodeJob } from "../queue";
import type { Segment } from "./breakdownHelpers";

const GENERIC_LABEL = /^speaker[\s_-]*\d+$/i;
const TEN_MIN_MS = 10 * 60 * 1000;
const TWENTY_MIN_MS = 20 * 60 * 1000;
const MAX_WINDOW_CHARS = 25_000;

/** Distinct labels that look like raw diarization output (not real names). */
export function genericLabels(segments: Segment[]): Set<string> {
  const out = new Set<string>();
  for (const s of segments) {
    if (s.speaker && GENERIC_LABEL.test(s.speaker.trim())) out.add(s.speaker);
  }
  return out;
}

/** First 10 minutes; 20 when >2 speakers or a label never appears early. */
export function buildSpeakerWindow(
  segments: Segment[],
  labels: Set<string>
): { text: string } {
  const inWindow = (capMs: number) => segments.filter((s) => s.start_ms < capMs);
  let windowSegs = inWindow(TEN_MIN_MS);
  const early = new Set(windowSegs.map((s) => s.speaker).filter(Boolean));
  const missingEarly = [...labels].some((l) => !early.has(l));
  if (labels.size > 2 || missingEarly) windowSegs = inWindow(TWENTY_MIN_MS);

  const lines: string[] = [];
  let used = 0;
  for (const s of windowSegs) {
    const line = `[${formatHms(s.start_ms)}] (${s.speaker ?? "?"}) ${s.text}`;
    if (used + line.length > MAX_WINDOW_CHARS) break;
    lines.push(line);
    used += line.length;
  }
  return { text: lines.join("\n") };
}

const JUNK_NAME = /^(the\s+)?(host|guest|speaker|interviewer|co-?host|narrator|announcer|unknown)\b/i;

/** Validate the LLM reply: known labels only, high/medium confidence, sane names. */
export function parseSpeakerMap(
  raw: unknown,
  knownLabels: Set<string>
): Record<string, string> {
  const speakers = (raw as { speakers?: unknown })?.speakers;
  if (!Array.isArray(speakers)) return {};
  const map: Record<string, string> = {};
  for (const s of speakers as Array<Record<string, unknown>>) {
    const label = typeof s.label === "string" ? s.label : "";
    const name = typeof s.full_name === "string" ? s.full_name.trim() : "";
    const confidence = typeof s.confidence === "string" ? s.confidence : "";
    if (!knownLabels.has(label)) continue;
    if (confidence !== "high" && confidence !== "medium") continue;
    if (name.length < 3 || name.length > 80) continue;
    if (GENERIC_LABEL.test(name) || JUNK_NAME.test(name)) continue;
    map[label] = name;
  }
  return map;
}

const PROMPT = (meta: { podcast: string; episodeTitle: string; description: string | null },
                window: string): string => `You identify the real people speaking in a podcast transcript.

PODCAST: ${meta.podcast}
EPISODE TITLE: ${meta.episodeTitle}
${meta.description ? `EPISODE DESCRIPTION: ${meta.description.slice(0, 500)}` : ""}

The transcript below uses generic diarization labels. Using the metadata above (episode titles usually name the guest, the podcast name usually implies the host) and how the speakers introduce or address each other, determine each speaker's FULL REAL NAME.

Rules:
- Only name a speaker when the evidence supports it; otherwise use confidence "low".
- "confidence": "high" = named in title/description or explicitly introduced; "medium" = strongly implied (e.g. addressed by first name matching the title); "low" = a guess.
- full_name is a person's real name ("Joe Rogan"), never a role ("Host", "Guest").

TRANSCRIPT (opening):
${window}

Return ONLY valid JSON:
{ "speakers": [ { "label": "Speaker 0", "full_name": "Joe Rogan", "confidence": "high|medium|low" } ] }
Include every label that appears; use confidence "low" with full_name "" when unsure.`;

/** Shared core: no-throw contract is the CALLER's job (transcript tail wraps it). */
export async function identifySpeakers(episodeId: string): Promise<void> {
  const segments = await loadSegments(episodeId);
  if (segments.length === 0) {
    log.info("speakers: no segments, skipping", { episode: episodeId });
    return;
  }
  const labels = genericLabels(segments);
  if (labels.size === 0) {
    log.info("speakers: labels already named, skipping", { episode: episodeId });
    return;
  }

  const { data: episode, error: epErr } = await supabase
    .from("episodes")
    .select("title, description, podcast:podcasts(name)")
    .eq("id", episodeId)
    .single();
  if (epErr || !episode) throw new Error(`speakers: episode lookup failed: ${epErr?.message}`);
  const podcast = Array.isArray(episode.podcast) ? episode.podcast[0] : episode.podcast;

  const { text: window } = buildSpeakerWindow(segments, labels);
  const raw = await llmJson(
    PROMPT(
      { podcast: podcast?.name ?? "?", episodeTitle: episode.title, description: episode.description },
      window
    )
  );
  const map = parseSpeakerMap(raw, labels);
  if (Object.keys(map).length === 0) {
    log.info("speakers: no confident names, leaving labels", { episode: episodeId });
    return;
  }

  for (const [label, name] of Object.entries(map)) {
    const { error } = await supabase
      .from("episode_transcript_segments")
      .update({ speaker: name })
      .eq("episode_id", episodeId)
      .eq("speaker", label);
    if (error) throw new Error(`speakers: segment update failed for ${label}: ${error.message}`);
  }

  const { error: mapErr } = await supabase
    .from("episodes")
    .update({ speaker_map: map, speakers_identified_at: new Date().toISOString() })
    .eq("id", episodeId);
  // Pre-migration DBs lack the columns — names are already applied; log-and-continue.
  if (mapErr && /speaker_map|speakers_identified_at/i.test(mapErr.message ?? "")) {
    log.warn("speakers: speaker_map columns absent, applied names without audit map", {
      episode: episodeId,
    });
  } else if (mapErr) {
    throw new Error(`speakers: episode map persist failed: ${mapErr.message}`);
  }

  log.info("speakers: complete", { episode: episodeId, named: Object.keys(map).length });
}

export async function runSpeakersJob(job: EpisodeJob): Promise<void> {
  await identifySpeakers(job.episode_id);
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
cd worker && npx jest speakerId
```

- [ ] **Step 5: Wire the job type + transcript tail**

- `worker/src/queue.ts`: both `job_type` unions (`EpisodeJob`, `enqueueJob`) gain `"speakers"`.
- `worker/src/index.ts`: `import { runSpeakersJob } from "./jobs/speakers";` and add `speakers: runSpeakersJob` to `HANDLERS` (the claim list derives from `Object.keys(HANDLERS)`).
- `worker/src/jobs/transcript.ts`: at the very end of the successful path (AFTER segments persist + `transcript_status='ready'` + the existing breakdown enqueue), add the best-effort call:

```ts
  // Best-effort speaker naming — must never fail the transcript job.
  try {
    await identifySpeakers(job.episode_id);
  } catch (err) {
    log.warn("speakers: identification failed, keeping diarization labels", {
      episode: job.episode_id,
      error: String(err),
    });
  }
```

Placement note: run it BEFORE the breakdown enqueue if trivially possible — breakdown chunks then carry real names into takeaways/claims. Read the transcript job's tail and order it: segments persist → status ready → identifySpeakers (try/catch) → enqueue breakdown. If the existing structure makes that awkward, after the enqueue is acceptable (breakdown re-runs pick names up later) — note which you chose in the report.

- [ ] **Step 6: Full worker suite + typecheck — expect green (105 + new)**

```bash
cd worker && npx jest && npm run typecheck
```

- [ ] **Step 7: Commit**

```bash
git add worker/src
git commit -m "feat(worker): transcript speaker identification — LLM names for diarization labels"
```

### Task 2b: Gold-ring speaker chips in the transcript UI

**Files:**
- Modify: `components/episode/EpisodeTranscriptSection.tsx`

Repo rule (CLAUDE.md): **speakers always get the gold gradient ring**. The transcript section currently renders a plain initials circle per speaker group — swap it for the canonical `GoldRingAvatar` from `@/components/v3` (read its props first; it supports a name-only fallback that renders initials on the `from-amber-900/30 to-amber-800/20 text-dld-gold2` gradient). Named speakers ("Joe Rogan" → "JR") and generic labels ("Speaker 0" → its existing short form) both go through it. Keep the chip size consistent with the current layout (small — check GoldRingAvatar's size prop; pick the closest).

- [ ] **Step 1:** Read `components/v3`'s `GoldRingAvatar` (props: name/image/size) and the current chip markup in `EpisodeTranscriptSection.tsx`; swap the chip, preserving group layout and the active-segment highlight.
- [ ] **Step 2:** Verify: `/Users/ankit/code/dLogos/node_modules/.bin/tsc --noEmit -p .` clean; scoped eslint on the file clean.
- [ ] **Step 3:** Commit `feat(episodes): gold-ring speaker avatars in transcript section`.

### Task 3: Docs + tech-debt

**Files:**
- Modify: `docs/features/episodes/architecture.md`, `docs/tech-debt.md`

- [ ] **Step 1:** `episodes.md`: add the speakers step to the pipeline table + Mermaid (`transcript --> speakers` best-effort side-step, and the standalone `speakers` job), one row describing in-place renaming + `speaker_map` audit. Keep it to ~4 lines — brevity is a hard requirement.
- [ ] **Step 2:** `docs/tech-debt.md` entries (match format): (a) speaker names are window-based — late-arriving third speakers in 3h+ episodes may stay generic (upgrade: second pass over full transcript); (b) no re-run trigger from the admin UI (backfill = manual `speakers` job enqueue); (c) speaker avatars: named speakers could link to `profiles` rows when a matching guest exists (ties into `campaign_guest_profile_id`).
- [ ] **Step 3: Commit** `docs(episodes): speaker identification architecture + tech-debt`.

### Task 4: Deploy + staging verification (needs user auth for enqueue)

- [ ] **Step 1:** Push + PR to `develop` (when the user says go). CI gates: `check-migration-order`, worker tests, Supabase preview.
- [ ] **Step 2:** After merge: confirm the `Deploy database migrations` step succeeds on the develop staging run (the run's later config steps are slow — don't wait for the whole run).
- [ ] **Step 3:** Deploy staging worker: `cd worker && railway up --service episode-worker-staging --detach` (project `af4d7ea1-a494-4a76-b9fa-39507b1e64c2`, account ankit@1to3.xyz).
- [ ] **Step 4:** Backfill the Rogan demo episode (user authorizes the queue insert, same as the factcheck run):

```bash
curl -s -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/episode_jobs" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" -H "Prefer: return=representation" \
  -d '{"episode_id":"d8f7f32f-40ca-48b0-b831-faff3627b01d","job_type":"speakers"}'
```

- [ ] **Step 5:** Verify: job `done`; `episodes.speaker_map` populated (expect Joe Rogan + Aravind Srinivas); segments' `speaker` values renamed; testnet transcript section shows names + derived initials chips ("JR"/"AS"); worker logs show `speakers: complete named=N`.
- [ ] **Step 6 (optional, cheap):** re-enqueue `breakdown` then `factcheck` for the episode so takeaway/claim attribution picks up real names (~1 min total on DeepSeek).

## Self-review notes (applied)

- **Spec coverage:** prompt-based naming over first ~10 min ✅ (Task 2, `buildSpeakerWindow`); "longer if multiple speakers" ✅ (20-min extension on >2 speakers or missing-early labels); full names like "Joe Rogan"/"Aravind Srinivas" ✅ (metadata-primed prompt + junk-name/label-echo rejection).
- **Idempotency/re-runs:** transcript job delete+reinserts segments (labels reset, identification re-runs); standalone `speakers` job on an already-named episode no-ops via the `genericLabels` guard.
- **Failure containment:** transcript tail wraps in try/catch; standalone job failures follow normal retry semantics; pre-migration `speaker_map` column absence degrades to warn (same idiom as `ai_summary`/`start_ms`).
- **Type consistency:** `Segment` (from `breakdownHelpers`) has `start_ms/end_ms/speaker/text` — matches `loadSegments`' select; `formatHms` takes ms.
