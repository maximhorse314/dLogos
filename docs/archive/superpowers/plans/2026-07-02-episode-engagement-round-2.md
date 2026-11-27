# Episode Engagement Round 2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ten upgrades to the episode experience: DeepSeek-powered pipeline (takeaways, summary, fact-check), full transcript + ask-the-episode AI on the page, hardened community loop (comment reports → Slack, reply notifications, profile activity), auto-featured processed episodes on the podcast page, and a "Keep the conversation going" nomination section.

**Architecture:** The worker (Railway) gains a provider-switchable LLM client (DeepSeek primary, Grok fallback) and two new outputs: an episode AI summary and a `factcheck` job writing `episode_claims`. The Next app gains three page sections ported from `prototypes/episode/` (transcript, ask, fact-checks, follow-ups), a DeepSeek-backed `/ask` API with lexical retrieval, and community wiring that reuses the existing notifications table and `lib/slack.ts`.

**Tech Stack:** Next.js Pages Router, Supabase (service-role in API routes), TanStack Query (no new SWR), DeepSeek chat-completions API (OpenAI-compatible), worker = plain Node 22 + tsx + jest.

## Global Constraints

- **Branch/PR:** work on this worktree branch, PR targets `develop` (never `main`).
- **Commits:** commit at **phase boundaries** (user preference overrides per-task commits), only after worker jest + scoped tsc/eslint are green. Never push until the user asks.
- **Migrations:** new files must sort AFTER `20260702130000_episode_ratings_half_stars.sql`. Use the reserved timestamps in each task. Run `npm run migrations:check-order` after committing (it only sees committed files). Never apply DDL manually to staging/prod — CI does it on merge.
- **API envelope:** every route returns `{success, data, message, error}` via `successResponse`/`errorResponse` from `utils/apiHelpers`; auth via `withApiSecurity`, public GET via `withPublicReadApi`.
- **Data fetching:** new client fetching uses TanStack Query with keys in `lib/queryKeys.ts` (`episodeKeys`). No new SWR.
- **Analytics:** new user actions get events named from `constants/analyticsEvents.ts` (`ANALYTICS_EVENTS`), registered in `docs/analytics-events.md` in the same change. Never inline event-name literals.
- **Images:** any external image URL goes through `getProxiedImageUrl`.
- **Worker:** node ≥22; worker deps live in `worker/package.json` only; worker tests in `worker/src/__tests__/`; run from inside `worker/`.
- **Docs:** update `docs/features/episodes/architecture.md` in the same PR (Phase E). Log deferred items in `docs/tech-debt.md`.
- **DeepSeek env var:** `DEEPSEEK_API_KEY` is needed in **three places**: Vercel (ask-the-episode API), Railway `episode-worker` + `episode-worker-staging` (takeaways/summary/fact-check). The user adds it to the main checkout's `.env.local`; Phase F pushes it to Vercel/Railway with the user's go-ahead.
- **Verification tooling in this worktree:** use the main checkout's binaries with nvm node v22 on PATH (worktrees have no own node_modules):
  `tsc`: `/Users/ankit/code/dLogos/node_modules/.bin/tsc --noEmit -p .`
  `eslint`: `npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . <files>`
  Run once per phase, not per task.

## Prototype sources (read before porting UI)

All four new sections have working prototype implementations with mock data — port their JSX/visuals, replace mock data with the real wiring specified per task:

- `prototypes/episode/components/TranscriptSection.tsx` (skip entity-hover + fan-attribution — mock-only, YAGNI)
- `prototypes/episode/components/AskTheEpisode.tsx`
- `prototypes/episode/components/FactChecksSection.tsx`
- `prototypes/episode/components/FollowUpsSection.tsx`
- `prototypes/episode/components/EpisodeSummarySection.tsx` (only the "episode in 30 seconds" TLDR block — insight cards already exist as takeaways)
- Shared shapes: `prototypes/episode/components/types.ts`, mock data: `data.ts`

---

# Phase A — DeepSeek foundation (worker)

### Task 0: Worktree setup

**Files:** none (environment only)

- [ ] **Step 1: Link app deps + env into this worktree**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/intelligent-keller-145b80
[ -e node_modules ] || ln -s /Users/ankit/code/dLogos/node_modules node_modules
[ -f .env.local ] || cp /Users/ankit/code/dLogos/.env.local .env.local
```

- [ ] **Step 2: Install worker deps locally (worker has its OWN node_modules)**

```bash
cd worker && npm install && npx jest
```

Expected: existing suites pass (`takeawayGrounding`, transcript parse, etc.). Keep `worker/package-lock.json` churn out of commits unless deps actually change.

### Task 1: Provider-switchable LLM client in the worker

**Files:**
- Create: `worker/src/jobs/llm.ts`
- Modify: `worker/src/config.ts`
- Modify: `worker/src/jobs/breakdown.ts` (imports only)
- Delete: `worker/src/jobs/grok.ts` (absorbed)
- Test: `worker/src/__tests__/llm.test.ts`

**Interfaces:**
- Produces: `llmJson(prompt: string): Promise<unknown>` — drop-in replacement for `grokJson`; `activeProvider(): {name: "deepseek"|"grok", model: string}`; `parseJsonReply(raw: string): unknown` (exported for tests).
- Consumes: `config.deepseekApiKey`, `config.grokApiKey` (both now optional; at least one required at call time).

- [ ] **Step 1: Write the failing test**

```ts
// worker/src/__tests__/llm.test.ts
import { parseJsonReply, pickProvider } from "../jobs/llm";

describe("parseJsonReply", () => {
  it("parses bare JSON", () => {
    expect(parseJsonReply('{"a":1}')).toEqual({ a: 1 });
  });
  it("strips ```json fences", () => {
    expect(parseJsonReply('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
  it("throws on empty", () => {
    expect(() => parseJsonReply("")).toThrow();
  });
});

describe("pickProvider", () => {
  it("prefers deepseek when its key is set", () => {
    expect(pickProvider({ deepseekApiKey: "x", grokApiKey: "y" }).name).toBe("deepseek");
  });
  it("falls back to grok", () => {
    expect(pickProvider({ deepseekApiKey: null, grokApiKey: "y" }).name).toBe("grok");
  });
  it("throws when no key at all", () => {
    expect(() => pickProvider({ deepseekApiKey: null, grokApiKey: null })).toThrow(/No LLM API key/);
  });
});
```

- [ ] **Step 2: Run it — expect FAIL (module not found)**

```bash
cd worker && npx jest llm.test
```

- [ ] **Step 3: Implement `worker/src/jobs/llm.ts`**

```ts
/**
 * Provider-switchable JSON LLM client. DeepSeek is the primary provider;
 * Grok-4 remains as fallback so the worker keeps running if only the old
 * key is configured. Same contract as the old grokJson().
 */
import { config } from "../config";

export interface ProviderKeys {
  deepseekApiKey: string | null;
  grokApiKey: string | null;
}

export interface Provider {
  name: "deepseek" | "grok";
  url: string;
  model: string;
  key: string;
  /** DeepSeek supports OpenAI-style JSON mode; Grok-4 does not need it. */
  jsonMode: boolean;
}

export function pickProvider(keys: ProviderKeys): Provider {
  if (keys.deepseekApiKey) {
    return {
      name: "deepseek",
      url: "https://api.deepseek.com/v1/chat/completions",
      model: "deepseek-chat",
      key: keys.deepseekApiKey,
      jsonMode: true,
    };
  }
  if (keys.grokApiKey) {
    return {
      name: "grok",
      url: "https://api.x.ai/v1/chat/completions",
      model: "grok-4",
      key: keys.grokApiKey,
      jsonMode: false,
    };
  }
  throw new Error("No LLM API key configured (set DEEPSEEK_API_KEY or GROK_API_KEY)");
}

export function activeProvider(): Provider {
  return pickProvider({ deepseekApiKey: config.deepseekApiKey, grokApiKey: config.grokApiKey });
}

export function parseJsonReply(raw: string): unknown {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) throw new Error("Empty LLM response");
  const jsonStr = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(jsonStr);
}

export async function llmJson(prompt: string): Promise<unknown> {
  const provider = activeProvider();
  const res = await fetch(provider.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: provider.model,
      messages: [{ role: "user", content: prompt }],
      ...(provider.jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`${provider.name} ${res.status}: ${errText.slice(0, 300)}`);
  }
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return parseJsonReply(body.choices?.[0]?.message?.content ?? "");
}
```

- [ ] **Step 4: Update `worker/src/config.ts`** — both keys optional (at-least-one enforced at call time so a redeploy never crashes on boot):

```ts
export const config = {
  supabaseUrl: required("SUPABASE_URL"),
  supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
  deepseekApiKey: process.env.DEEPSEEK_API_KEY ?? null, // primary LLM when set
  grokApiKey: process.env.GROK_API_KEY ?? null,         // fallback LLM
  deepgramApiKey: process.env.DEEPGRAM_API_KEY ?? null,
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 5000),
  maxAttempts: Number(process.env.MAX_JOB_ATTEMPTS ?? 3),
};
```

- [ ] **Step 5: Rewire `breakdown.ts`** — replace `import { grokJson } from "./grok"` with `import { llmJson } from "./llm"` and rename the two call sites (`grokJson(` → `llmJson(`). Update the two log messages mentioning grok ("chunk grok call failed" → "chunk llm call failed", same for narrow). Delete `worker/src/jobs/grok.ts`.

- [ ] **Step 6: Run all worker tests + typecheck — expect PASS**

```bash
cd worker && npx jest && npm run typecheck
```

### Task 2: Episode AI summary (migration + generation)

**Files:**
- Create: `supabase/migrations/20260702150000_episodes_ai_summary.sql`
- Modify: `worker/src/jobs/breakdown.ts`
- Test: `worker/src/__tests__/summary.test.ts`

**Interfaces:**
- Produces: `episodes.ai_summary` (text, nullable) + `episodes.ai_summary_generated_at` (timestamptz); worker writes both at breakdown time. `sanitizeSummary(raw: unknown): string | null` exported from `breakdown.ts`.

- [ ] **Step 1: Migration** (guard with IF NOT EXISTS — prod has had manual-patch drift before):

```sql
-- AI-generated "episode in 30 seconds" summary, written by the worker's
-- breakdown job. Distinct from the RSS-provided episodes.description.
ALTER TABLE public.episodes
  ADD COLUMN IF NOT EXISTS ai_summary text,
  ADD COLUMN IF NOT EXISTS ai_summary_generated_at timestamptz;
```

- [ ] **Step 2: Failing test**

```ts
// worker/src/__tests__/summary.test.ts
import { sanitizeSummary } from "../jobs/breakdown";

describe("sanitizeSummary", () => {
  it("trims and returns a normal summary", () => {
    expect(sanitizeSummary("  A tight recap.  ")).toBe("A tight recap.");
  });
  it("rejects non-strings and empties", () => {
    expect(sanitizeSummary(undefined)).toBeNull();
    expect(sanitizeSummary(42)).toBeNull();
    expect(sanitizeSummary("   ")).toBeNull();
  });
  it("caps at 1200 chars on a word boundary", () => {
    const long = "word ".repeat(400);
    const out = sanitizeSummary(long)!;
    expect(out.length).toBeLessThanOrEqual(1200);
    expect(out.endsWith("…")).toBe(true);
  });
});
```

Run: `cd worker && npx jest summary.test` — expect FAIL.

- [ ] **Step 3: Implement in `breakdown.ts`**

Add the export:

```ts
/** Clamp the narrow-step summary to something safe to render verbatim. */
export function sanitizeSummary(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (!t) return null;
  if (t.length <= 1200) return t;
  const cut = t.slice(0, 1200);
  return cut.slice(0, cut.lastIndexOf(" ")) + "…";
}
```

Extend `NARROW_PROMPT`'s returned JSON contract — add to the JSON example block:

```
  "summary": "3-5 sentence 'episode in 30 seconds' overview"
```

and to the Requirements list:

```
- summary: a punchy 3-5 sentence overview of the WHOLE episode a fan reads in 30 seconds. Specific — name the guest's actual arguments, not vague themes. No markdown, no bullet lists.
```

In `runBreakdownJob`, capture it from the narrow result (typed `summary?: string` alongside `takeaways`/`chapters`) and persist after the chapters insert, resilient to the column not existing yet (same pattern as the `start_ms` retry):

```ts
  const summary = sanitizeSummary(narrowSummary);
  if (summary) {
    const { error: sumErr } = await supabase
      .from("episodes")
      .update({ ai_summary: summary, ai_summary_generated_at: new Date().toISOString() })
      .eq("id", job.episode_id);
    if (sumErr && /ai_summary/i.test(sumErr.message ?? "")) {
      log.warn("breakdown: ai_summary column absent, skipping summary persist", {
        episode: job.episode_id,
      });
    } else if (sumErr) {
      throw new Error(`Failed to persist summary: ${sumErr.message}`);
    }
  }
```

(`narrowSummary` = `narrowResult.summary` captured where takeaways/chapters are; when the narrow call fails entirely the summary is simply skipped — takeaway fallback behavior is unchanged.)

- [ ] **Step 4: Verify + phase gate**

```bash
cd worker && npx jest && npm run typecheck
```

- [ ] **Step 5: Commit Phase A**

```bash
git add worker/ supabase/migrations/20260702150000_episodes_ai_summary.sql
git commit -m "feat(worker): DeepSeek-first LLM client + episode AI summary generation"
npm run migrations:check-order
```

---

# Phase B — Episode page: summary, transcript, ask, fact-check

### Task 3: Render the AI summary at the top of the episode page

**Files:**
- Modify: `interfaces/episode.ts` (add `ai_summary: string | null` to `Episode`)
- Modify: `components/episode/EpisodeHero.tsx`

**Interfaces:**
- Consumes: `episode.ai_summary` (already flows through `loadEpisodePage`'s `select("*")` — no loader change needed).

- [ ] **Step 1:** Add `ai_summary?: string | null;` to the `Episode` interface.

- [ ] **Step 2:** In `EpisodeHero.tsx`, where the description block renders today: when `episode.ai_summary` is present, render it FIRST as the primary copy under an eyebrow, and demote the RSS description into the existing More/Less collapse (collapsed by default, relabeled "From the show"). Port the visual container from `prototypes/episode/components/EpisodeSummarySection.tsx` (the TLDR block only). Skeleton:

```tsx
{episode.ai_summary ? (
  <div className="mt-4">
    <p className="text-[11px] font-semibold uppercase tracking-wider text-dld-gold2 flex items-center gap-1.5">
      <SparklesIcon className="w-3.5 h-3.5" /> The episode in 30 seconds
    </p>
    <p className="mt-1.5 text-sm leading-relaxed text-gray-700 dark:text-gray-300">
      {episode.ai_summary}
    </p>
    {episode.description ? (
      /* existing More/Less toggle wraps the RSS description, collapsed, labeled "From the show" */
      null
    ) : null}
  </div>
) : (
  /* current description block, unchanged fallback */
)}
```

Keep the existing description-rendering code as the no-summary fallback — episodes processed before this ships have no `ai_summary`.

### Task 4: Full transcript on the page

**Files:**
- Create: `pages/api/v2/episodes/[id]/transcript.ts`
- Create: `hooks/queries/useEpisodeTranscript.ts`
- Create: `components/episode/EpisodeTranscriptSection.tsx`
- Modify: `lib/queryKeys.ts`, `pages/podcasts/[slug]/episodes/[episodeSlug].tsx` (mount section + nav item)

**Interfaces:**
- Produces: `GET /api/v2/episodes/:id/transcript?page=0` → `data: { segments: Array<{idx:number,start_ms:number,end_ms:number|null,speaker:string|null,text:string}>, total: number, page: number, page_size: 500, has_more: boolean }`. Query key `episodeKeys.transcript(episodeId)` (infinite).
- Consumes: `useEpisodePlayer()` (`seekTo`, current time) from `components/episode/EpisodePlayerContext.tsx`; `formatMs` from `lib/episodes/time`.

- [ ] **Step 1: API route** — public read, heavy-cacheable:

```ts
// pages/api/v2/episodes/[id]/transcript.ts
import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { EpisodeIdQuerySchema } from "@/schemas/episode";

const PAGE_SIZE = 500;
const PageSchema = z.coerce.number().int().min(0).max(200).default(0);

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) return res.status(400).json(errorResponse("Invalid episode ID"));
  const page = PageSchema.parse(req.query.page ?? 0);

  const supabase = createBackendServiceRoleClient();
  const from = page * PAGE_SIZE;
  const { data, error, count } = await supabase
    .from("episode_transcript_segments")
    .select("idx, start_ms, end_ms, speaker, text", { count: "exact" })
    .eq("episode_id", idValidation.data.id)
    .order("idx", { ascending: true })
    .range(from, from + PAGE_SIZE - 1);
  if (error) {
    console.error("[transcript] select failed", idValidation.data.id, error);
    return res.status(500).json(errorResponse("Failed to load transcript"));
  }
  const total = count ?? 0;
  res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
  return res.status(200).json(
    successResponse({
      segments: data ?? [],
      total,
      page,
      page_size: PAGE_SIZE,
      has_more: from + (data?.length ?? 0) < total,
    })
  );
}
```

- [ ] **Step 2: Query key + hook** — add to `episodeKeys` in `lib/queryKeys.ts`: `transcript: (episodeId: string) => ["episode", "transcript", episodeId] as const`. Hook uses `useInfiniteQuery`:

```ts
// hooks/queries/useEpisodeTranscript.ts
import { useInfiniteQuery } from "@tanstack/react-query";
import { episodeKeys } from "@/lib/queryKeys";

export interface TranscriptSegment {
  idx: number; start_ms: number; end_ms: number | null; speaker: string | null; text: string;
}
interface TranscriptPage {
  segments: TranscriptSegment[]; total: number; page: number; page_size: number; has_more: boolean;
}

async function fetchPage(episodeId: string, page: number): Promise<TranscriptPage> {
  const res = await fetch(`/api/v2/episodes/${episodeId}/transcript?page=${page}`);
  const body = await res.json();
  if (!res.ok || !body.success) throw new Error(body.error ?? "Failed to load transcript");
  return body.data;
}

export function useEpisodeTranscript(episodeId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: episodeKeys.transcript(episodeId),
    queryFn: ({ pageParam }) => fetchPage(episodeId, pageParam as number),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.has_more ? last.page + 1 : undefined),
    enabled,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}
```

- [ ] **Step 3: Section component** — port layout from `prototypes/episode/components/TranscriptSection.tsx`, real behavior:
  - Mount only when `episode.transcript_status === "ready"`; fetch is `enabled` on first expand (section header always visible with a "Show transcript" toggle so 925-segment payloads aren't fetched for every visitor).
  - Render speaker label (initials chip via `initialsFromName` from `utils/utils` — no avatars in real data), clickable `[h:mm:ss]` (uses `formatMs`) that calls `seekTo(start_ms / 1000)`.
  - Active-segment highlight: from `useEpisodePlayer()` current time, highlight the segment where `start_ms <= t < next.start_ms`.
  - Search box filters loaded segments client-side (`text.toLowerCase().includes(q)`); when `hasNextPage`, show "Load more (N of total)" + a "Load all" button that loops `fetchNextPage()` until exhausted (search notes it only covers loaded portion until then).
  - Consecutive segments from the same speaker group into one block (prototype behavior).

- [ ] **Step 4: Mount on the page** — in `pages/podcasts/[slug]/episodes/[episodeSlug].tsx`, add `<EpisodeTranscriptSection …/>` with DOM id `transcript` between Chapters and Reviews, and add `{ id: "transcript", label: "Transcript" }` to the `V3SectionNav` items (conditional on `transcript_status === "ready"`).

### Task 5: Ask the episode (DeepSeek)

**Files:**
- Create: `lib/llm/deepseek.ts` (app-side chat client)
- Create: `lib/episodes/askRetrieval.ts` (pure lexical retrieval)
- Create: `pages/api/v2/episodes/[id]/ask.ts`
- Create: `components/episode/AskEpisodeSection.tsx`
- Modify: `pages/podcasts/[slug]/episodes/[episodeSlug].tsx`, `constants/analyticsEvents.ts`
- Test: `__tests__/askRetrieval.test.ts` (next to existing app jest tests — mirror the location pattern of `services/__tests__/`)

**Interfaces:**
- Produces: `POST /api/v2/episodes/:id/ask` body `{question: string}` (auth required) → `data: { answer: string, citations: Array<{hms: string, seconds: number}>, model: "deepseek-chat" }`, `message` on failure.
- Produces: `selectContext(segments, question, maxChars): {context: string}` and `extractCitations(answer: string): Array<{hms, seconds}>`.
- Consumes: `parseTimeParam`-style hms math — reimplement tiny `hmsToSeconds` locally in `askRetrieval.ts` (worker's `parseHms` is not importable from the app).

- [ ] **Step 1: Failing tests for retrieval**

```ts
// services/__tests__/askRetrieval.test.ts
import { selectContext, extractCitations, hmsToSeconds } from "@/lib/episodes/askRetrieval";

const seg = (idx: number, start: number, text: string) => ({
  idx, start_ms: start, end_ms: start + 5000, speaker: "Host", text,
});

describe("selectContext", () => {
  it("prefers segments sharing terms with the question and includes neighbors", () => {
    const segments = [
      seg(0, 0, "totally unrelated chatter"),
      seg(1, 60000, "we discussed artificial intelligence safety at length"),
      seg(2, 65000, "the alignment problem is hard"),
      seg(3, 900000, "sports talk"),
    ];
    const { context } = selectContext(segments, "what did they say about AI safety?", 4000);
    expect(context).toContain("artificial intelligence safety");
    expect(context).toContain("alignment problem"); // neighbor window
    expect(context).not.toContain("sports talk");
  });
  it("caps context length", () => {
    const segments = Array.from({ length: 500 }, (_, i) => seg(i, i * 5000, `filler about topic ${i}`));
    const { context } = selectContext(segments, "topic", 2000);
    expect(context.length).toBeLessThanOrEqual(2200); // cap + one trailing block tolerance
  });
});

describe("extractCitations", () => {
  it("pulls [h:mm:ss] markers with seconds", () => {
    expect(extractCitations("They cover it at [1:02:03] and again [0:05:10].")).toEqual([
      { hms: "1:02:03", seconds: 3723 },
      { hms: "0:05:10", seconds: 310 },
    ]);
  });
});

describe("hmsToSeconds", () => {
  it("parses h:mm:ss and mm:ss", () => {
    expect(hmsToSeconds("1:02:03")).toBe(3723);
    expect(hmsToSeconds("05:10")).toBe(310);
  });
});
```

Run app jest (from the worktree, main checkout's bin): `./node_modules/.bin/jest askRetrieval` — expect FAIL.

- [ ] **Step 2: Implement `lib/episodes/askRetrieval.ts`**

```ts
/** Lexical retrieval for ask-the-episode: no embeddings, term-overlap scoring
 *  over transcript segments with a ±2-segment context window per hit. */

export interface AskSegment {
  idx: number; start_ms: number; end_ms: number | null; speaker: string | null; text: string;
}

const STOP = new Set(["the","a","an","and","or","of","to","in","on","at","is","are","was","were","what","who","how","why","did","they","say","about","it","this","that","do","does"]);

function terms(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
}

export function hmsToSeconds(hms: string): number {
  const parts = hms.split(":").map(Number);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function fmtHms(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function selectContext(
  segments: AskSegment[],
  question: string,
  maxChars = 12000
): { context: string } {
  const qTerms = new Set(terms(question));
  const scored = segments.map((seg, i) => {
    const sTerms = terms(seg.text);
    let hits = 0;
    for (const t of sTerms) if (qTerms.has(t)) hits++;
    return { i, score: sTerms.length ? hits / Math.sqrt(sTerms.length) : 0 };
  });
  const top = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, 12);
  const include = new Set<number>();
  for (const { i } of top) for (let j = Math.max(0, i - 2); j <= Math.min(segments.length - 1, i + 2); j++) include.add(j);

  const ordered = [...include].sort((a, b) => a - b);
  const blocks: string[] = [];
  let used = 0;
  for (const i of ordered) {
    const seg = segments[i];
    const line = `[${fmtHms(seg.start_ms)}]${seg.speaker ? ` (${seg.speaker})` : ""} ${seg.text}`;
    if (used + line.length > maxChars) break;
    blocks.push(line);
    used += line.length;
  }
  return { context: blocks.join("\n") };
}

export function extractCitations(answer: string): Array<{ hms: string; seconds: number }> {
  const seen = new Set<string>();
  const out: Array<{ hms: string; seconds: number }> = [];
  for (const m of answer.matchAll(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g)) {
    if (!seen.has(m[1])) {
      seen.add(m[1]);
      out.push({ hms: m[1], seconds: hmsToSeconds(m[1]) });
    }
  }
  return out;
}
```

Run the test — expect PASS. (Adjust stop-word list if the first fixture scores 0 — the test is the spec.)

- [ ] **Step 3: App-side DeepSeek client `lib/llm/deepseek.ts`** (server-only by usage — API routes import it; do NOT add `import "server-only"`, it breaks the Pages Router build):

```ts
export interface DeepseekChatArgs {
  system: string;
  user: string;
  maxTokens?: number;
}

export async function deepseekChat({ system, user, maxTokens = 700 }: DeepseekChatArgs): Promise<string> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new Error("DEEPSEEK_API_KEY not configured");
  const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: maxTokens,
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`deepseek ${res.status}: ${errText.slice(0, 300)}`);
  }
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = body.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Empty deepseek response");
  return text;
}
```

- [ ] **Step 4: API route `pages/api/v2/episodes/[id]/ask.ts`** — auth required (LLM cost), tight rate limit:

```ts
import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { EpisodeIdQuerySchema } from "@/schemas/episode";
import { selectContext, extractCitations, type AskSegment } from "@/lib/episodes/askRetrieval";
import { deepseekChat } from "@/lib/llm/deepseek";

const BodySchema = z.object({ question: z.string().trim().min(3).max(300) });
const PAGE = 1000;

async function loadAllSegments(supabase: ReturnType<typeof createBackendServiceRoleClient>, episodeId: string): Promise<AskSegment[]> {
  const all: AskSegment[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await supabase
      .from("episode_transcript_segments")
      .select("idx, start_ms, end_ms, speaker, text")
      .eq("episode_id", episodeId)
      .order("idx", { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    all.push(...(data as AskSegment[]));
    if (data.length < PAGE) break;
  }
  return all;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const idValidation = EpisodeIdQuerySchema.safeParse(req.query);
  if (!idValidation.success) return res.status(400).json(errorResponse("Invalid episode ID"));
  const bodyResult = BodySchema.safeParse(req.body);
  if (!bodyResult.success) {
    return res.status(400).json(errorResponse("invalid_question", "Ask a question between 3 and 300 characters."));
  }

  try {
    const supabase = createBackendServiceRoleClient();
    const segments = await loadAllSegments(supabase, idValidation.data.id);
    if (segments.length === 0) {
      return res.status(400).json(errorResponse("no_transcript", "This episode doesn't have a transcript yet."));
    }
    const { context } = selectContext(segments, bodyResult.data.question);
    const answer = await deepseekChat({
      system:
        "You answer questions about a podcast episode using ONLY the transcript excerpts provided. " +
        "Cite timestamps inline in square brackets exactly as they appear, e.g. [1:02:03]. " +
        "If the excerpts don't cover the question, say so plainly. 2-5 sentences, no markdown.",
      user: `TRANSCRIPT EXCERPTS:\n${context}\n\nQUESTION: ${bodyResult.data.question}`,
    });
    return res.status(200).json(
      successResponse(
        { answer, citations: extractCitations(answer), model: "deepseek-chat" },
        "Answer ready."
      )
    );
  } catch (error) {
    console.error("[episode ask] failed", idValidation.data.id, error);
    return res
      .status(502)
      .json(errorResponse("ask_failed", "Couldn't get an answer right now — please try again."));
  }
}
```

- [ ] **Step 5: UI `components/episode/AskEpisodeSection.tsx`** — port `prototypes/episode/components/AskTheEpisode.tsx` visuals; real behavior:
  - Suggested-question pills built from chapter titles (`"What do they say about ${chapter.title}?"`, first 4).
  - Submit → auth-gate via `AuthenticationDialog` (mirror `EpisodeCommentsSection`'s pattern) → `useMutation` POSTing to `/ask` → answer card with citation chips (`▶ h:mm:ss`) calling `seekTo(seconds)`.
  - Attribution row: `Powered by DeepSeek` chip (asset from Task 7's `public/images/ai/deepseek.svg`, text fallback) + muted `GPT · Claude — coming soon` chips (disabled buttons).
  - Loading state on the button; error state renders the envelope `message`.
  - Fire `captureEvent(ANALYTICS_EVENTS.episode.askSubmitted)` (added in Task 13's registry step — use the constant, define it now).
  - Mount only when `transcript_status === "ready"`; DOM id `ask`, nav label "Ask".

- [ ] **Step 6: Verify** — `./node_modules/.bin/jest askRetrieval` PASS; scoped tsc at phase end.

### Task 6: Fact-check pipeline (worker + migration)

**Files:**
- Create: `supabase/migrations/20260702150001_episode_claims.sql`
- Create: `worker/src/jobs/factcheck.ts`
- Modify: `worker/src/index.ts` (HANDLERS + claimed job types), `worker/src/queue.ts` (type union), `worker/src/jobs/breakdown.ts` (auto-enqueue), `worker/src/jobs/breakdownHelpers.ts` (export loadSegments if it lives in breakdown.ts — move it to breakdownHelpers so both jobs share it)
- Test: `worker/src/__tests__/factcheckGrounding.test.ts`

**Interfaces:**
- Produces: `episode_claims` table; job type `"factcheck"`; `validateClaims(raw: unknown, allowedHms: Set<string>, ceilingMs: number): ValidClaim[]` exported from `factcheck.ts`.
- Consumes: `llmJson`, `chunkSegments`, `formatHms`, `parseHms` from Task 1 / existing helpers.

- [ ] **Step 1: Migration `20260702150001_episode_claims.sql`**

```sql
-- AI fact-check output for an episode (factcheck worker job).
-- Verdicts mirror the prototype: verified / context (needs context) / disputed.
CREATE TABLE IF NOT EXISTS public.episode_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  claim text NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('verified', 'context', 'disputed')),
  explanation text NOT NULL,
  source_name text,
  source_url text,
  start_ms integer,
  position integer NOT NULL DEFAULT 0,
  model text NOT NULL DEFAULT 'deepseek-chat',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_episode_claims_episode ON public.episode_claims(episode_id, position);

ALTER TABLE public.episode_claims ENABLE ROW LEVEL SECURITY;
CREATE POLICY "episode_claims_public_read" ON public.episode_claims FOR SELECT USING (true);
-- Writes: service_role only (no insert/update policies).
```

- [ ] **Step 2: Failing test**

```ts
// worker/src/__tests__/factcheckGrounding.test.ts
import { validateClaims } from "../jobs/factcheck";

const allowed = new Set(["0:10:00", "1:00:00"]);

describe("validateClaims", () => {
  it("keeps well-formed claims and grounds hms to start_ms", () => {
    const out = validateClaims(
      { claims: [{ claim: "X said Y", verdict: "verified", explanation: "because", at_hms: "0:10:00", source_name: "Nature", source_url: "https://nature.com/x" }] },
      allowed,
      7_200_000
    );
    expect(out).toHaveLength(1);
    expect(out[0].start_ms).toBe(600_000);
  });
  it("nulls ungrounded timestamps instead of dropping the claim", () => {
    const out = validateClaims(
      { claims: [{ claim: "c", verdict: "disputed", explanation: "e", at_hms: "9:99:99" }] },
      allowed,
      7_200_000
    );
    expect(out[0].start_ms).toBeNull();
  });
  it("drops invalid verdicts, empty claims, and non-https sources", () => {
    const out = validateClaims(
      {
        claims: [
          { claim: "a", verdict: "true", explanation: "e" },
          { claim: "", verdict: "verified", explanation: "e" },
          { claim: "b", verdict: "context", explanation: "e", source_url: "javascript:alert(1)" },
        ],
      },
      allowed,
      7_200_000
    );
    expect(out).toHaveLength(1);
    expect(out[0].claim).toBe("b");
    expect(out[0].source_url).toBeNull();
  });
  it("caps at 8 claims", () => {
    const claims = Array.from({ length: 12 }, (_, i) => ({ claim: `c${i}`, verdict: "verified", explanation: "e" }));
    expect(validateClaims({ claims }, allowed, 1)).toHaveLength(8);
  });
});
```

Run: `cd worker && npx jest factcheck` — expect FAIL.

- [ ] **Step 3: Implement `worker/src/jobs/factcheck.ts`**

Map-reduce like breakdown. Move `loadSegments` from `breakdown.ts` into `breakdownHelpers.ts` (export it; update breakdown's import) so both jobs share one loader.

```ts
/**
 * Factcheck job — extract check-worthy factual claims from the transcript and
 * verdict them from model knowledge (no web search yet; the UI carries a
 * disclaimer). Map: up to 2 candidate claims per chunk. Reduce: pick the 4-8
 * most significant, final verdicts + short explanations + optional source.
 */
import { supabase } from "../supabase";
import { log } from "../log";
import { llmJson } from "./llm";
import type { EpisodeJob } from "../queue";
import { formatHms, parseHms, chunkSegments, loadSegments, type Chunk } from "./breakdownHelpers";

const VERDICTS = new Set(["verified", "context", "disputed"]);

export interface ValidClaim {
  claim: string;
  verdict: "verified" | "context" | "disputed";
  explanation: string;
  source_name: string | null;
  source_url: string | null;
  start_ms: number | null;
}

export function validateClaims(raw: unknown, allowedHms: Set<string>, ceilingMs: number): ValidClaim[] {
  const claims = (raw as { claims?: unknown[] })?.claims;
  if (!Array.isArray(claims)) return [];
  const out: ValidClaim[] = [];
  for (const c of claims as Array<Record<string, unknown>>) {
    const claim = typeof c.claim === "string" ? c.claim.trim() : "";
    const explanation = typeof c.explanation === "string" ? c.explanation.trim() : "";
    const verdict = typeof c.verdict === "string" ? c.verdict : "";
    if (!claim || !explanation || !VERDICTS.has(verdict)) continue;
    let start_ms: number | null = null;
    if (typeof c.at_hms === "string" && allowedHms.has(c.at_hms)) {
      const parsed = parseHms(c.at_hms);
      if (parsed !== null && parsed <= ceilingMs) start_ms = parsed;
    }
    const rawUrl = typeof c.source_url === "string" ? c.source_url.trim() : "";
    const source_url = /^https:\/\//i.test(rawUrl) ? rawUrl : null;
    out.push({
      claim,
      verdict: verdict as ValidClaim["verdict"],
      explanation,
      source_name: typeof c.source_name === "string" && c.source_name.trim() ? c.source_name.trim() : null,
      source_url,
      start_ms,
    });
    if (out.length === 8) break;
  }
  return out;
}

const CHUNK_PROMPT = (chunk: Chunk): string => `You are a rigorous fact-checker reviewing a podcast transcript chunk.

Extract UP TO 2 specific, check-worthy FACTUAL CLAIMS made by a speaker (statistics, historical facts, scientific statements, concrete assertions about companies/people). Skip opinions, predictions, and vague statements. For each claim give a preliminary verdict from your knowledge:
- "verified": consistent with well-established facts
- "context": partly true but missing important context
- "disputed": contradicts well-established facts

Also copy "at_hms": the [h:mm:ss] marker EXACTLY as it appears nearest the claim.

TRANSCRIPT CHUNK (${formatHms(chunk.startMs)} – ${chunk.endMs !== null ? formatHms(chunk.endMs) : "end"}):
${chunk.text}

Return ONLY valid JSON:
{ "claims": [ { "claim": "…", "verdict": "verified|context|disputed", "explanation": "1-2 sentences", "at_hms": "h:mm:ss", "source_name": "optional well-known source", "source_url": "optional https URL you are confident exists" } ] }
If there are no check-worthy claims, return { "claims": [] }.`;

const NARROW_PROMPT = (candidates: unknown[]): string => `You are a rigorous fact-checker. From these candidate claims extracted from one podcast episode, select the 4-8 MOST significant and interesting (dedupe near-duplicates). Re-check each verdict carefully; keep explanations to 1-2 sentences; keep at_hms EXACTLY as given in the candidate. Only include source_name/source_url when you are confident the source is real; otherwise omit them.

CANDIDATES:
${JSON.stringify(candidates, null, 2)}

Return ONLY valid JSON in the same { "claims": [...] } shape.`;

export async function runFactcheckJob(job: EpisodeJob): Promise<void> {
  const segments = await loadSegments(job.episode_id);
  if (segments.length === 0) throw new Error(`No transcript segments for episode ${job.episode_id}`);
  const chunks = chunkSegments(segments);

  const candidates: Array<Record<string, unknown>> = [];
  for (let i = 0; i < chunks.length; i++) {
    try {
      const result = (await llmJson(CHUNK_PROMPT(chunks[i]))) as { claims?: Array<Record<string, unknown>> };
      if (Array.isArray(result.claims)) candidates.push(...result.claims);
    } catch (err) {
      log.warn("factcheck: chunk llm call failed", { episode: job.episode_id, chunk: i, error: String(err) });
    }
  }
  if (candidates.length === 0) {
    log.info("factcheck: no check-worthy claims found", { episode: job.episode_id });
    return; // legitimate empty outcome — job completes, no rows
  }

  let narrowed: unknown = { claims: candidates };
  try {
    narrowed = await llmJson(NARROW_PROMPT(candidates));
  } catch (err) {
    log.warn("factcheck: narrow llm call failed, using raw candidates", { episode: job.episode_id, error: String(err) });
  }

  const allowedHms = new Set(
    candidates.map((c) => c.at_hms).filter((v): v is string => typeof v === "string")
  );
  const last = segments[segments.length - 1];
  const claims = validateClaims(narrowed, allowedHms, last.end_ms ?? last.start_ms);

  const { error: delErr } = await supabase.from("episode_claims").delete().eq("episode_id", job.episode_id);
  if (delErr) throw new Error(`Failed to clear old claims: ${delErr.message}`);
  if (claims.length > 0) {
    const rows = claims.map((c, idx) => ({ episode_id: job.episode_id, position: idx, model: "deepseek-chat", ...c }));
    const { error: insErr } = await supabase.from("episode_claims").insert(rows);
    // Pre-migration DB instances lack the table — log-and-skip, never fail the job.
    if (insErr && /episode_claims/i.test(insErr.message ?? "")) {
      log.warn("factcheck: episode_claims table absent, skipping persist", { episode: job.episode_id });
    } else if (insErr) {
      throw new Error(`Failed to insert claims: ${insErr.message}`);
    }
  }
  log.info("factcheck: complete", { episode: job.episode_id, claims: claims.length });
}
```

(`model` should record the actually-used provider: use `activeProvider().model` instead of the literal.)

- [ ] **Step 4: Wire the job type**
  - `worker/src/queue.ts`: extend the `job_type` union with `"factcheck"`.
  - `worker/src/index.ts`: add `factcheck: runFactcheckJob` to `HANDLERS` and `"factcheck"` to the claimed-types array passed to `claimJob`.
  - `worker/src/jobs/breakdown.ts`: at the very end of `runBreakdownJob`, auto-enqueue best-effort (mirror how transcript enqueues breakdown): `await enqueueJob(job.episode_id, "factcheck").catch((e) => log.warn("factcheck enqueue failed", { error: String(e) }));`

- [ ] **Step 5: Verify** — `cd worker && npx jest && npm run typecheck` PASS.

### Task 7: Fact-check UI section

**Files:**
- Modify: `lib/episodes/loadEpisodePage.ts` (+ `EpisodePageData.claims`)
- Create: `components/episode/EpisodeFactChecksSection.tsx`
- Create: `public/images/ai/deepseek.svg` (official DeepSeek whale logomark — download from their press/brand assets; if unavailable, ship a text-only chip and note it)
- Modify: `pages/podcasts/[slug]/episodes/[episodeSlug].tsx`

**Interfaces:**
- Produces: `EpisodeClaim { claim, verdict: "verified"|"context"|"disputed", explanation, source_name, source_url, start_ms, position }` exported from `loadEpisodePage.ts`.

- [ ] **Step 1: Loader** — in `loadEpisodePage`, after chapters, fetch claims with the same table-may-not-exist resilience:

```ts
let claims: EpisodeClaim[] = [];
try {
  const { data: claimRows, error: claimErr } = await supabase
    .from("episode_claims")
    .select("claim, verdict, explanation, source_name, source_url, start_ms, position")
    .eq("episode_id", episode.id)
    .order("position", { ascending: true });
  if (!claimErr && claimRows) claims = claimRows as EpisodeClaim[];
} catch { /* table absent — leave [] */ }
```

Add `claims` to `EpisodePageData` and the return object.

- [ ] **Step 2: Section component** — port `prototypes/episode/components/FactChecksSection.tsx` (verdict badge colors, left color bar, 2-col grid, seek button, source link with `rel="noopener noreferrer"`). Real additions:
  - Header attribution: DeepSeek logo chip + copy `Fact-checked by DeepSeek` and muted chips `GPT · Claude — coming soon`.
  - Disclaimer line under the header: `AI-generated verdicts from model knowledge — verify important claims against the linked sources.`
  - Seek chip only when `start_ms !== null` → `seekTo(start_ms / 1000)`.
  - Render only when `claims.length > 0`; DOM id `fact-check`, nav label "Fact check".

- [ ] **Step 3: Mount + nav** — add between Takeaways and Chapters sections; conditional nav item.

- [ ] **Step 4: Phase B gate + commit**

```bash
/Users/ankit/code/dLogos/node_modules/.bin/tsc --noEmit -p .
./node_modules/.bin/jest askRetrieval
cd worker && npx jest && npm run typecheck && cd ..
git add -A && git commit -m "feat(episodes): AI summary display, full transcript, ask-the-episode (DeepSeek), fact-check pipeline + section"
npm run migrations:check-order
```

---

# Phase C — Community: reports, notifications, profile, follow-ups

### Task 8: Comment report button → Slack

**Files:**
- Create: `supabase/migrations/20260702150002_episode_comment_reports.sql`
- Create: `pages/api/v2/episodes/comments/[commentId]/report.ts`
- Modify: `components/episode/EpisodeCommentsSection.tsx`, `schemas/episode.ts`

**Interfaces:**
- Produces: `POST /api/v2/episodes/comments/:commentId/report` body `{reason?: string}` → `message: "Thanks — our team will review this comment."`; duplicate report → same success message (idempotent).
- Consumes: `sendSlack` from `lib/slack.ts` (needs `SLACK_BOT_TOKEN` on Vercel — Phase F).

- [ ] **Step 1: Migration `20260702150002_episode_comment_reports.sql`**

```sql
-- Fan-submitted reports on episode comments. Read by admins only
-- (service-role; no public policies), deduped per reporter.
CREATE TABLE IF NOT EXISTS public.episode_comment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL REFERENCES public.episode_comments(id) ON DELETE CASCADE,
  reporter_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (comment_id, reporter_profile_id)
);
CREATE INDEX IF NOT EXISTS idx_episode_comment_reports_comment ON public.episode_comment_reports(comment_id);
ALTER TABLE public.episode_comment_reports ENABLE ROW LEVEL SECURITY;
-- no public policies: service_role only
```

- [ ] **Step 2: Schema** — add to `schemas/episode.ts`:

```ts
export const ReportEpisodeCommentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
```

- [ ] **Step 3: API route**

```ts
// pages/api/v2/episodes/comments/[commentId]/report.ts
import { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAllAuthUserProfileId } from "@/utils/auth";
import { ReportEpisodeCommentSchema } from "@/schemas/episode";
import { sendSlack } from "@/lib/slack";

const QuerySchema = z.object({ commentId: z.string().uuid() });
const CHANNEL = process.env.SLACK_MODERATION_CHANNEL ?? "#moderation";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const q = QuerySchema.safeParse(req.query);
  if (!q.success) return res.status(400).json(errorResponse("Invalid comment ID"));
  const body = ReportEpisodeCommentSchema.safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json(errorResponse("invalid_reason", "Reason is too long (max 500 characters)."));

  try {
    const supabase = createBackendServiceRoleClient();
    const reporterId = await getAllAuthUserProfileId(req, supabase);

    const { data: comment } = await supabase
      .from("episode_comments")
      .select(
        "id, content, author:profiles!episode_comments_profile_id_fkey(id, username, first_name, last_name), episode:episodes(slug, title, podcast:podcasts(slug, name))"
      )
      .eq("id", q.data.commentId)
      .single();
    if (!comment) return res.status(404).json(errorResponse("not_found", "That comment no longer exists."));

    const { error: insErr } = await supabase
      .from("episode_comment_reports")
      .insert({ comment_id: q.data.commentId, reporter_profile_id: reporterId, reason: body.data.reason ?? null });
    // 23505 = already reported by this user — treat as success (idempotent).
    if (insErr && insErr.code !== "23505") {
      console.error("[comment report] insert failed", q.data.commentId, insErr);
      return res.status(500).json(errorResponse("report_failed", "Couldn't submit the report — please try again."));
    }

    if (!insErr) {
      const author = Array.isArray(comment.author) ? comment.author[0] : comment.author;
      const episode: any = Array.isArray(comment.episode) ? comment.episode[0] : comment.episode;
      const podcast = Array.isArray(episode?.podcast) ? episode.podcast[0] : episode?.podcast;
      const url = `https://dlogos.xyz/podcasts/${podcast?.slug}/episodes/${episode?.slug}#discussion`;
      void sendSlack({
        channel: CHANNEL,
        text:
          `🚩 Episode comment reported\n` +
          `Episode: ${episode?.title ?? "?"} (${url})\n` +
          `Author: ${[author?.first_name, author?.last_name].filter(Boolean).join(" ") || author?.username || author?.id}\n` +
          `Comment: "${(comment.content ?? "").slice(0, 300)}"\n` +
          `Reason: ${body.data.reason ?? "(none given)"}\n` +
          `Comment ID: ${comment.id}`,
      });
    }

    return res.status(200).json(successResponse({ reported: true }, "Thanks — our team will review this comment."));
  } catch (error) {
    console.error("[comment report] POST error", q.data.commentId, error);
    if ((error as Error).message?.includes("Auth error")) {
      return res.status(401).json(errorResponse("unauthorized", "Sign in to report a comment."));
    }
    return res.status(500).json(errorResponse("report_failed", "Couldn't submit the report — please try again."));
  }
}
```

(Verify the profiles FK join alias — if PostgREST rejects `profiles!episode_comments_profile_id_fkey`, use the same `author:profiles(...)` join the comments GET uses.)

- [ ] **Step 4: UI** — in `EpisodeCommentsSection.tsx`, add a small flag icon button to each comment row's action cluster (next to like/reply, also on replies). Clicking opens a compact inline popover/dialog: optional reason textarea (max 500), Cancel / Report buttons. On submit POST the route, show the envelope `message` inline (success state swaps the flag to a muted "Reported" label for the session). Auth-gate exactly like the like button. Fire `captureEvent(ANALYTICS_EVENTS.episode.commentReported, { comment_id })`.

### Task 9: Reply notifications

**Files:**
- Modify: `interfaces/notification.ts`, `pages/api/v2/episodes/[id]/comments.ts`, `components/notifications/notificationCopy.ts`

**Interfaces:**
- Produces: `NotificationType.EPISODE_COMMENT_REPLY = "EPISODE_COMMENT_REPLY"`; metadata `EpisodeCommentReplyMetadata { podcast_slug, episode_slug, episode_title, replier_name, comment_excerpt }`; rows inserted with `to = parent author's profiles.supabase_user_id`.
- No migration needed — `notifications.type` is text; bell realtime + unread badge work as-is.

- [ ] **Step 1: Types** — add to the enum and:

```ts
export interface EpisodeCommentReplyMetadata {
  podcast_slug: string;
  episode_slug: string;
  episode_title: string;
  replier_name: string | null;
  comment_excerpt: string; // parent comment, first ~80 chars
}
```

Add it to the `V1NotificationMetadata` union.

- [ ] **Step 2: Insert on reply** — in `handlePost` of the comments route, after the successful insert, fire-and-forget (must never fail the comment POST):

```ts
    if (parent_comment_id) {
      void notifyParentAuthor(supabase, {
        episodeId,
        parentCommentId: parent_comment_id,
        replierProfileId: profileId,
      }).catch((e) => console.error("[episode comments] reply notification failed", e));
    }
```

with, in the same file:

```ts
async function notifyParentAuthor(
  supabase: ReturnType<typeof createBackendServiceRoleClient>,
  args: { episodeId: string; parentCommentId: string; replierProfileId: string }
) {
  const [{ data: parent }, { data: episode }, { data: replier }] = await Promise.all([
    supabase
      .from("episode_comments")
      .select("profile_id, content, author:profiles(supabase_user_id)")
      .eq("id", args.parentCommentId)
      .single(),
    supabase
      .from("episodes")
      .select("slug, title, podcast:podcasts(slug)")
      .eq("id", args.episodeId)
      .single(),
    supabase
      .from("profiles")
      .select("first_name, last_name, username")
      .eq("id", args.replierProfileId)
      .single(),
  ]);
  const author = Array.isArray(parent?.author) ? parent?.author[0] : parent?.author;
  const recipientAuthId = author?.supabase_user_id ?? null;
  // Self-replies and wallet-only/anon authors get no in-app notification.
  if (!parent || !episode || !recipientAuthId || parent.profile_id === args.replierProfileId) return;
  const podcast = Array.isArray(episode.podcast) ? episode.podcast[0] : episode.podcast;
  const replierName =
    [replier?.first_name, replier?.last_name].filter(Boolean).join(" ").trim() ||
    replier?.username || null;
  await supabase.from("notifications").insert({
    type: "EPISODE_COMMENT_REPLY",
    severity: "LOW",
    message: null,
    metadata: {
      podcast_slug: podcast?.slug ?? "",
      episode_slug: episode.slug,
      episode_title: episode.title,
      replier_name: replierName,
      comment_excerpt: (parent.content ?? "").slice(0, 80),
    },
    from: null,
    to: recipientAuthId,
  });
}
```

(Column is quoted `"to"`/`"from"` in SQL; supabase-js object keys `to`/`from` are fine. Verify `profiles.supabase_user_id` is the actual column name via a quick grep before implementing — the nomination trigger uses it.)

- [ ] **Step 3: Copy renderer** — in `notificationCopy.ts`:

```ts
  if (n.type === NotificationType.EPISODE_COMMENT_REPLY) {
    const meta = safeMeta<EpisodeCommentReplyMetadata>(n);
    if (!meta) return { title: "Someone replied to your comment.", href: null };
    return {
      title: `${meta.replier_name ?? "Someone"} replied to your comment on ${meta.episode_title}.`,
      href: `/podcasts/${meta.podcast_slug}/episodes/${meta.episode_slug}#discussion`,
    };
  }
```

Ensure the Discussion section's wrapper has `id="discussion"` (it's a nav target already — verify).

### Task 10: Profile page shows all episode comments + ratings

**Files:**
- Modify: `components/profile/EpisodeActivitySections.tsx`
- Modify: `docs/tech-debt.md`

The `/api/v2/episode-activity/[profileId]` API already returns the profile's episode comments (as `notes`) and all ratings — the component just under-renders them.

- [ ] **Step 1:** In `EpisodeActivitySections.tsx`:
  - Retitle the `notes` section header from `"Notes"` to `"Episode comments"` (the data IS `episode_comments`).
  - Remove the `.filter((r) => r.review)` on ratings so star-only ratings appear; in the render, make the review paragraph conditional (`{r.review ? <p>…</p> : null}`) and retitle the section "Ratings & reviews".
- [ ] **Step 2:** Add a `docs/tech-debt.md` entry: episode comments/ratings/saves still aren't in the unified `get_user_activity_feed` RPC (profile shows them via the separate `episode-activity` endpoint + SWR; migrate to TanStack + fold into the feed when the feed is next touched).

### Task 11: "Keep the conversation going" section

**Files:**
- Modify: `lib/episodes/loadEpisodePage.ts` (+ `followUps`)
- Create: `components/episode/EpisodeFollowUpsSection.tsx`
- Modify: `pages/podcasts/[slug]/episodes/[episodeSlug].tsx`

**Interfaces:**
- Produces: `EpisodePageData.followUps: Array<{ profileSlug: string, xHandle: string | null, name: string, imageUrl: string | null, pitch: string | null, votes: number }>` — top 3 nominees of the podcast by signature count, excluding the episode's campaign guest.
- Consumes: the same `get_nomination_counts_v2` RPC + profile hydration used by `lib/load-podcast-detail.ts` — extract/reuse its helper (export a `loadTopNominees(supabase, podcastId, limit)` from `lib/load-podcast-detail.ts` if not already exported; do NOT duplicate the query).

- [ ] **Step 1: Loader** — in `loadEpisodePage`, after `campaignGuest`:

```ts
let followUps: EpisodeFollowUp[] = [];
try {
  const nominees = await loadTopNominees(supabase, podcast.id, 4);
  followUps = nominees
    .filter((n) => n.profile_id !== episode.campaign_guest_profile_id)
    .slice(0, 3)
    .map((n) => ({
      profileSlug: n.slug,
      xHandle: n.x_handle ?? null,
      name: n.display_name,
      imageUrl: n.image_url ?? null,
      pitch: n.bio ? n.bio.slice(0, 140) : null,
      votes: n.votes_count,
    }));
} catch (e) {
  console.error("[loadEpisodePage] followUps failed:", e);
}
```

(Adapt field names to `loadTopNominees`' actual return type — read `lib/load-podcast-detail.ts` first; if its nominee shape lacks `profile_id`, filter by slug against `campaignGuest.profileSlug` instead.)

- [ ] **Step 2: Section component** — port `prototypes/episode/components/FollowUpsSection.tsx`:
  - Header: `Keep the conversation going` / sub: `The conversations this episode set up. Nominate a guest to kick off the next campaign.`
  - Card per follow-up: `GoldRingAvatar` (from `@/components/v3`, image via `getProxiedImageUrl`), name + `@handle` (when `xHandle`), pitch line, `{votes} want this` with users icon.
  - **Nominate button**: primary CTA opens the engage modal — `useEngageGlobal().open(...)` with the quick-vote intent for that nominee, matching exactly how `V3NominationLeaderboard` (or the guest page) triggers a vote for an existing nominee (read `components/engage/EngageProvider.tsx` + `intents.ts` for the config shape; vote analytics ride the engage chokepoint for free). Card body links to `/podcasts/[podcastSlug]/guests/[slug]`.
  - Trailing ghost card `Suggest someone else` → `open` with `ENGAGE_INTENTS.SUGGEST_GUEST` (same wiring as V3Hero's `handleSuggestGuest`).
  - Render only when `followUps.length > 0`; mount ABOVE `MoreEpisodesCarousel`, DOM id `follow-ups` (no nav item — keep nav tight).

- [ ] **Step 3: Phase C gate + commit**

```bash
/Users/ankit/code/dLogos/node_modules/.bin/tsc --noEmit -p .
npx eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to . components/episode components/profile components/notifications pages/api/v2/episodes
git add -A && git commit -m "feat(episodes): comment reports → Slack, reply notifications, profile activity, keep-the-conversation-going"
npm run migrations:check-order
```

---

# Phase D — Podcast page: auto-feature processed episodes

### Task 12: Auto-featured episodes

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/episodes-rss.ts`
- Modify: `components/podcast/v3/V3LatestEpisodes.tsx`

**Interfaces:**
- Produces: each table-synced episode in the `episodes-rss` response gains `has_breakdown: boolean`; new query param `processed=1` returns only processed episodes (transcript ready + takeaways exist), newest first.

- [ ] **Step 1: API** — in the table-synced branch of `episodes-rss.ts`:
  - After fetching the page of episodes, batch-check breakdowns: `supabase.from("episode_takeaways").select("episode_id").in("episode_id", ids)` → set `has_breakdown` per row (dedupe ids client-side; one query, no N+1).
  - `?processed=1`: fetch the podcast's episodes with `transcript_status = 'ready'` ordered by `date_published desc` limit 50, run the same takeaways check, return the first `limit` that have takeaways (same response shape, all `has_breakdown: true`). Keep the 10-min cache header.
  - Live-RSS fallback episodes: `has_breakdown: false` (no DB rows to check).

- [ ] **Step 2: Client** — in `V3LatestEpisodes.tsx`:
  - Alongside the existing page fetch, fetch `?processed=1&limit=6` once (TanStack `useQuery`, key `episodeKeys.podcastProcessed(podcastId)` — add to `lib/queryKeys.ts`).
  - Featured set = manual `featuredGuids` ∪ processed guids. Auto-featured cards get the existing featured treatment plus a distinct badge: `✨ AI breakdown` (amber for manual "Featured" stays as-is; auto badge uses the violet accent) — a processed episode that is ALSO manually featured keeps the manual badge.
  - Render order: within the grid page, sort featured-first (stable within groups by date) so processed episodes surface without breaking pagination.
  - Cards for processed episodes link to the episode page (already do when `slug`/`id` present — verify).

- [ ] **Step 3: Phase D gate + commit**

```bash
/Users/ankit/code/dLogos/node_modules/.bin/tsc --noEmit -p .
git add -A && git commit -m "feat(podcast): auto-feature episodes with AI breakdowns in Latest Episodes"
```

---

# Phase E — Analytics, docs, tech-debt

### Task 13: Analytics registry + docs + architecture doc

**Files:**
- Modify: `constants/analyticsEvents.ts`, `docs/analytics-events.md`, `docs/features/episodes/architecture.md`, `docs/tech-debt.md`

- [ ] **Step 1: Events** — check the existing `episode` group in `ANALYTICS_EVENTS` (PR #1919/#1920 added episode events; follow their exact naming prefix, e.g. `episode_v1:`). Add:
  - `askSubmitted: "episode_v1:ask_submitted"` (props: `episode_id`) — fired in `AskEpisodeSection` (Task 5 already imports it).
  - `commentReported: "episode_v1:comment_reported"` (props: `comment_id`) — fired in Task 8.
  - `transcriptExpanded: "episode_v1:transcript_expanded"` (props: `episode_id`) — fire on first expand in Task 4's section.
  - Follow-up nominate clicks are NOT a new event — the engage modal chokepoint already captures the vote/suggestion (chokepoint rule).
- [ ] **Step 2:** Register all three in `docs/analytics-events.md` under the episodes feature set.
- [ ] **Step 3: Architecture doc** — update `docs/features/episodes/architecture.md`: DeepSeek-first LLM client (+ fallback), `ai_summary` on episodes, `factcheck` job + `episode_claims`, transcript + ask endpoints (lexical retrieval, no embeddings), comment reports + Slack, `EPISODE_COMMENT_REPLY` notification, auto-featured logic. Update its Mermaid pipeline diagram (transcript → breakdown → factcheck chain).
- [ ] **Step 4: Tech-debt entries** (one line each): ask-the-episode uses lexical retrieval (upgrade path: embeddings); fact-check verdicts are model-knowledge only (no web search); transcript search covers loaded pages only until "Load all"; `EpisodeActivitySections` + comments/ratings hooks still on SWR; multi-model (GPT/Claude) provider picker for ask/fact-check is UI-stubbed only.
- [ ] **Step 5: Commit**

```bash
git add constants/analyticsEvents.ts docs/
git commit -m "docs(episodes): analytics events, architecture doc, tech-debt for engagement round 2"
```

---

# Phase F — Env, deploy, staging verification (needs user)

### Task 14: Keys out, staging verified

**Blockers to confirm with the user before running:** DeepSeek key available in `.env.local` (main checkout); OK to write env vars to Vercel + Railway; OK to redeploy staging worker.

- [ ] **Step 1: Read the key** from `/Users/ankit/code/dLogos/.env.local` (`DEEPSEEK_API_KEY=`). If absent, stop and ask the user for it.
- [ ] **Step 2: Vercel** (ask-the-episode): `vercel env add DEEPSEEK_API_KEY production` (+ `preview`), piping the value. Also `vercel env ls | grep SLACK_BOT_TOKEN` — if missing, tell the user comment-report Slack pings will silently no-op until they add a bot token (route still records reports in the DB).
- [ ] **Step 3: Railway** (worker; account ankit@1to3.xyz): set `DEEPSEEK_API_KEY` on `episode-worker-staging` first, redeploy, watch logs for `provider: deepseek` on the next breakdown. Keep `GROK_API_KEY` in place as fallback. Prod service only after staging verification.
- [ ] **Step 4: Staging E2E after the PR merges to develop** (CI applies the 3 migrations):
  1. Re-enqueue the Rogan verification episode (staging, id `d8f7f32f-40ca-48b0-b831-faff3627b01d`): insert `episode_jobs` row `job_type='breakdown'` per `worker/README.md` "Manual SQL" (app-code-path/worker writes are allowed; manual DDL is not — this is a data insert into a worker queue table, the established verification path from the last session; get the user's OK first).
  2. Confirm on testnet episode page: AI summary at top, fact-check section with DeepSeek attribution, transcript section expands + seeks, ask returns an answer with working `▶` citations.
  3. Comment flow: reply to a comment from a second account → bell notification appears; report a comment → row in `episode_comment_reports` (+ Slack ping if token set).
  4. Podcast page: the processed episode shows the `✨ AI breakdown` badge and sorts first.
- [ ] **Step 5:** Open the PR to `develop` when the user asks (never push unprompted).

---

## Self-review notes (already applied)

- **Spec coverage:** items 1→Task 1, 2→Tasks 2+3, 3→Task 4, 4→Task 5, 5→Tasks 6+7, 6→Task 8 (replies/ratings-on-comments already shipped in PR #1920 — verified in code), 7→Task 10, 8→Task 9, 9→Task 12, 10→Task 11. DeepSeek-for-takeaways = Task 1 (worker switch) + Phase F (key on Railway; the user's "put on Vercel" additionally covers Task 5's ask API).
- **Type consistency:** `llmJson` replaces `grokJson` everywhere; `loadSegments` moves to `breakdownHelpers` before Task 6 consumes it; `EpisodeClaim` shape matches the migration's columns; notification metadata keys match `notificationCopy.ts` accessors.
- **Known verify-before-trust points called out inline:** `loadTopNominees` export shape (Task 11), profiles FK join alias (Task 8), `profiles.supabase_user_id` column name (Task 9), existing `ANALYTICS_EVENTS.episode` prefix (Task 13).
