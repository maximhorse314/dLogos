# General-Purpose Nominations — PR 3: Web People Search + Create-Nominee Bridge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fan can nominate anyone on the internet: when local search runs thin, an AI web search finds real people (name, headline, image, socials); one click turns a result into a `profiles` row and the existing FK-keyed vote flow takes over — in both the engage vote step and the SearchOverlay.

**Architecture:** Port PR #1599's 388-line route into `services/webPeopleSearch/` (provider call → coerce → wiki-enrich → **Supabase-backed cache** with server-computed `person_key`). Two thin envelope-compliant routes: `GET /api/v2/search/web-people` (search) and `POST /api/v2/profiles/from-web-search` (cache-referenced creation — the client never supplies profile fields, D3). Creation dedupes deterministically (x_handle → wikidata_id → name-candidates-with-`force`), persists the best image to the `speaker-profile-images` bucket, indexes to ES, and returns `{id, slug, x_handle?}` that drops straight into the PR-2 speaker context. One shared `WebPeopleResults` component renders on both surfaces; one TanStack hook pair owns fetching/creation + the analytics chokepoints.

**Tech Stack:** Next.js Pages Router, TanStack Query, zod, Anthropic Haiku (`web_search` tool) via `utils/claudeClient.ts` + OpenAI A/B path, Supabase (service-role table + Storage), Elasticsearch, Jest, Storybook.

**Spec:** `docs/superpowers/specs/2026-07-01-general-purpose-nominations-design.md` §7 PR 3, D1–D5, D8, §6.1–6.2, §9. Supersedes PR #1599 (close unmerged at the end; its UA fix + UI carried over). **Builds on merged #1918/#1921** — branch off `origin/develop`.

## Global Constraints

- Branch `feature/general-purpose-nominations-pr3` off `origin/develop`; PR to `develop`. Worktree already exists at `.claude/worktrees/general-purpose-nominations-pr3`; never edit the main checkout.
- Shell setup per task: `export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:/Users/ankit/code/dLogos/node_modules/.bin:$PATH"` and run everything from inside the worktree (CWD drift to the main checkout causes phantom jest failures).
- Commit per task on the worktree branch (authorized); push + PR at the end (authorized); never merge.
- **Migration:** single file `20260703100000_create_web_people_searches.sql` — must sort after develop's head `20260702150000_get_user_list_signatures_profile_keyed.sql`. Verify with `node scripts/check-migration-order/run.mjs` **after committing** (the check reads committed HEAD, not the working tree). If develop's head advances past it while the PR is open: rename the file to a later timestamp AND close/reopen the PR (the Supabase preview branch will otherwise fail with "Remote migration versions not found" — the rename orphans the applied version; the reopen's first Supabase check may 400 with "Resource has been removed" during branch teardown — it self-heals, don't panic-push).
- No manual staging/prod DDL or data writes (standing rule) — migrations ride CI. No pgTAP needed this PR (no RPC changes; plain CREATE TABLE + ADD COLUMN).
- **Env gate:** ONE flag `NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED` ("true" to enable) read by BOTH the routes (server-authoritative) and the UI (to skip rendering the section). Default off everywhere → deploy is inert until the flag is set. `WEB_PEOPLE_SEARCH_DAILY_CAP` (server-only, default 2000) bounds LLM spend. *(Deviation from spec's `WEB_PEOPLE_SEARCH_ENABLED` name — single NEXT_PUBLIC_ flag so the client can gate rendering without burning a 503 probe per session; recorded in Plan Deviations.)*
- **Envelope everywhere:** `successResponse(data, message?)` / `errorResponse(error, message?)` from `utils/apiHelpers`; user-facing `message` on every failure path; `error` = stable code, never internals.
- **Analytics:** event names ONLY via `ANALYTICS_EVENTS` (new keys added in Task 7); capture at chokepoints (hook queryFn / mutation onSuccess / `postNominationSignature`), never per-CTA. Register new events in `docs/analytics-events.md` in the same change.
- **Identifier discipline (architecture doc):** everything the bridge returns/threads is `{id, slug, x_handle?}`; cache keys slug-first; `speakerIdentifier()` (slug-first) already handles the POST path.
- Shared-contract rule does NOT apply here (no ops-runner involvement) — `services/webPeopleSearch/` is app-only and may import SDKs; but `types.ts` must stay dependency-free (client components import its types).
- eslint on touched files: `eslint --no-eslintrc --config .eslintrc.json --resolve-plugins-relative-to /Users/ankit/code/dLogos <files>`. Full-suite jest tolerance: only the pre-existing failures in PR 1's ledger (dynamic-labs import, frontendAuthService, auth-callback/seed-save drift families); anything new is a regression.
- Images: any external URL rendered client-side goes through `getProxiedImageUrl` / `/api/v2/image-proxy` (house rule). Server-side create-time fetches enforce content-type whitelist (`image/jpeg|png|webp`) + 5 MB cap.

---

### Task 0: Worktree sanity (controller)

- [ ] `cd /Users/ankit/code/dLogos/.claude/worktrees/general-purpose-nominations-pr3 && git log --oneline -1` → expect `81727a4e8` (or newer develop).
- [ ] Copy jest/tsc plumbing check: `npx jest components/engage/__tests__ --silent 2>/dev/null || npx jest --listTests --silent | head -3` (from INSIDE the worktree) — confirms the runner resolves. `node -v` → v22.x.

---

### Task 1: Migration — `web_people_searches` + `profiles.web_search_metadata`

**Files:**
- Create: `supabase/migrations/20260703100000_create_web_people_searches.sql`
- Reference: service-role pattern `supabase/migrations/20260616170000_create_background_jobs.sql`; provenance-column precedent `20260610100002_merge_reserved_profiles_into_profiles.sql` (`idx_profiles_wikidata_id` already exists there — do NOT re-create it).

**Interfaces:**
- Produces: table `public.web_people_searches (id uuid PK, query_normalized text UNIQUE, provider text, results jsonb, created_at, expires_at, hit_count int, last_hit_at)` — service-role only. Column `profiles.web_search_metadata jsonb NULL`. Consumed by Tasks 3 (cache), 5 (create endpoint), 6 (insert).

- [ ] **Step 1: Write the migration**

```sql
-- Web people search cache + provenance (general-purpose nominations PR 3).
-- Durable server-side cache for GET /api/v2/search/web-people; ALSO the trust
-- source for POST /api/v2/profiles/from-web-search — the client only ever
-- references {search_id, person_key}, never supplies profile fields (spec D3).
-- created_at doubles as the daily LLM-spend meter: every row write (insert OR
-- expired-row refresh) stamps created_at = now(), so "rows created today" ==
-- "LLM calls today" (spec §9 daily cap).

CREATE TABLE IF NOT EXISTS public.web_people_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  query_normalized text NOT NULL UNIQUE,
  provider text NOT NULL,
  results jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  expires_at timestamptz NOT NULL,
  hit_count integer NOT NULL DEFAULT 0,
  last_hit_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_web_people_searches_created_at
  ON public.web_people_searches (created_at);

REVOKE ALL ON public.web_people_searches FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.web_people_searches TO service_role;

-- Provenance for web-created profiles (mirrors the wikidata_metadata pattern;
-- consolidating the provenance columns is logged tech debt, not done here).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS web_search_metadata jsonb;

COMMENT ON COLUMN public.profiles.web_search_metadata IS
  'Provenance for profiles created via web-people search: {query, person_key, provider, searched_at, source_profiles[]}. NULL for all other profiles.';
```

- [ ] **Step 2: Commit, then verify order** (the checker reads committed HEAD)

```bash
git add supabase/migrations/20260703100000_create_web_people_searches.sql
git commit -m "feat(db): web_people_searches cache table + profiles.web_search_metadata"
node scripts/check-migration-order/run.mjs
```
Expected: `✅ 1 new migration(s) all sort after base head (20260702150000) across origin/main, origin/develop.`

---

### Task 2: `services/webPeopleSearch/` — types, personKey, LLM-output parsing (pure logic, TDD)

**Files:**
- Create: `services/webPeopleSearch/types.ts`
- Create: `services/webPeopleSearch/personKey.ts`
- Create: `services/webPeopleSearch/parse.ts`
- Test: `services/__tests__/webPeopleSearch.parse.test.ts`

**Interfaces:**
- Produces (imported by every later task):

```typescript
// types.ts — ZERO runtime deps (client components import these types).
export type WebPersonPlatform =
  | "x" | "linkedin" | "instagram" | "wikipedia" | "wikidata"
  | "github" | "youtube" | "website" | "other";

export interface WebPersonProfile {
  platform: WebPersonPlatform;
  url: string;
  handle?: string;
}

export interface WebPerson {
  name: string;
  headline: string;
  image_url?: string;
  profiles: WebPersonProfile[];
}

/** A person as stored in web_people_searches.results — carries the
 *  server-computed person_key the create endpoint re-reads by (spec D3). */
export interface CachedWebPerson extends WebPerson {
  person_key: string;
}

export type WebSearchProvider = "anthropic" | "openai";

export interface WebPeopleSearchResult {
  search_id: string;
  query: string;
  provider: WebSearchProvider;
  people: CachedWebPerson[];
  cached: boolean;
}

/** POST /api/v2/profiles/from-web-search response payload. */
export interface CreateFromWebData {
  created: boolean;
  profile: import("@/services/nomineeProfileService").NomineeProfile | null;
  existing_candidates?: import("@/services/nomineeProfileService").NomineeProfile[];
}
```

```typescript
// personKey.ts
export function normalizePersonName(name: string): string; // lowercase, trim, collapse whitespace
export function personKey(person: WebPerson): string;      // sha256 hex slice(0,16) over name|sorted-profile-urls
// parse.ts
export function parseLlmPeople(text: string): WebPerson[]; // fence-strip, JSON.parse, zod-coerce, dedupe by personKey, cap 5
```

- [ ] **Step 1: Write the failing tests**

```typescript
// services/__tests__/webPeopleSearch.parse.test.ts
import { personKey, normalizePersonName } from "@/services/webPeopleSearch/personKey";
import { parseLlmPeople } from "@/services/webPeopleSearch/parse";

const sam = {
  name: "Sam Altman",
  headline: "CEO of OpenAI",
  profiles: [
    { platform: "x" as const, url: "https://x.com/sama", handle: "sama" },
    { platform: "wikipedia" as const, url: "https://en.wikipedia.org/wiki/Sam_Altman" },
  ],
};

describe("personKey", () => {
  it("is stable across profile order permutations", () => {
    const reversed = { ...sam, profiles: [...sam.profiles].reverse() };
    expect(personKey(sam)).toBe(personKey(reversed));
    expect(personKey(sam)).toMatch(/^[a-f0-9]{16}$/);
  });
  it("differs by name and by profile set", () => {
    expect(personKey({ ...sam, name: "Sam Bankman" })).not.toBe(personKey(sam));
    expect(personKey({ ...sam, profiles: [] })).not.toBe(personKey(sam));
  });
  it("normalizes name case/whitespace", () => {
    expect(normalizePersonName("  Sam   ALTMAN ")).toBe("sam altman");
    expect(personKey({ ...sam, name: " sam  ALTMAN " })).toBe(personKey(sam));
  });
});

describe("parseLlmPeople", () => {
  it("parses plain and fenced JSON", () => {
    const json = JSON.stringify({ people: [sam] });
    expect(parseLlmPeople(json)).toHaveLength(1);
    expect(parseLlmPeople("```json\n" + json + "\n```")).toHaveLength(1);
  });
  it("drops invalid people, coerces bad platform to 'other', caps at 5", () => {
    const people = [
      sam,
      { name: "", headline: "x", profiles: [] },                    // dropped: empty name
      { ...sam, name: "P3", profiles: [{ platform: "myspace", url: "https://a.b/c" }] }, // platform → other
      { ...sam, name: "P4" }, { ...sam, name: "P5" }, { ...sam, name: "P6" }, { ...sam, name: "P7" },
    ];
    const out = parseLlmPeople(JSON.stringify({ people }));
    expect(out.length).toBe(5);
    expect(out.find((p) => p.name === "P3")!.profiles[0].platform).toBe("other");
  });
  it("dedupes identical people (same personKey)", () => {
    const out = parseLlmPeople(JSON.stringify({ people: [sam, { ...sam }] }));
    expect(out).toHaveLength(1);
  });
  it("returns [] on garbage", () => {
    expect(parseLlmPeople("I could not find anyone.")).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify failure** — `npx jest services/__tests__/webPeopleSearch.parse.test.ts --silent` → FAIL (modules not found).

- [ ] **Step 3: Implement**

```typescript
// services/webPeopleSearch/personKey.ts
import { createHash } from "crypto";
import type { WebPerson } from "./types";

export function normalizePersonName(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, " ");
}

/** Stable hash identifying a person WITHIN a cached search result (spec D3):
 *  normalized name + sorted, trailing-slash-stripped profile URLs (name-only
 *  when the model returned no profiles). NOT globally unique — only unique
 *  enough to re-reference one person inside one results array. */
export function personKey(person: WebPerson): string {
  const urls = person.profiles
    .map((p) => p.url.toLowerCase().replace(/\/+$/, ""))
    .sort();
  const material = `${normalizePersonName(person.name)}|${urls.join(",")}`;
  return createHash("sha256").update(material).digest("hex").slice(0, 16);
}
```

```typescript
// services/webPeopleSearch/parse.ts
import { z } from "zod";
import type { WebPerson, WebPersonPlatform } from "./types";
import { personKey } from "./personKey";

const PLATFORMS: [WebPersonPlatform, ...WebPersonPlatform[]] = [
  "x", "linkedin", "instagram", "wikipedia", "wikidata",
  "github", "youtube", "website", "other",
];

const ProfileSchema = z.object({
  platform: z.enum(PLATFORMS).catch("other"),
  url: z.string().url().max(2000),
  handle: z.string().max(100).optional(),
});

const PersonSchema = z.object({
  name: z.string().min(1).max(200),
  headline: z.string().max(300).catch(""),
  image_url: z.string().url().max(2000).optional(),
  profiles: z.array(ProfileSchema).max(8).catch([]),
});

const MAX_PEOPLE = 5;

/** Coerce raw LLM text into a clean WebPerson[] — fence-strip, parse, validate
 *  per-person (invalid people are dropped, not fatal), dedupe by personKey. */
export function parseLlmPeople(text: string): WebPerson[] {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let raw: unknown;
  try {
    raw = JSON.parse(stripped);
  } catch {
    return [];
  }
  const arr = (raw as { people?: unknown[] })?.people;
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: WebPerson[] = [];
  for (const item of arr) {
    const parsed = PersonSchema.safeParse(item);
    if (!parsed.success) continue;
    const key = personKey(parsed.data);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(parsed.data);
    if (out.length === MAX_PEOPLE) break;
  }
  return out;
}
```

And `types.ts` exactly as in Interfaces above (plus a file-top comment: `// Domain types for web-people search. NO runtime imports — client components import these.`).

- [ ] **Step 4: Run to verify pass** — same command → PASS.
- [ ] **Step 5: Commit** — `feat(webPeopleSearch): types, person_key, LLM-output parsing`

---

### Task 3: Provider + Wikipedia enrichment + Supabase cache + orchestrator

**Files:**
- Create: `services/webPeopleSearch/errors.ts` (two error classes, shared without cycles)
- Create: `services/webPeopleSearch/provider.ts` (SYSTEM_PROMPT + Anthropic/OpenAI callers — ported verbatim from PR #1599, see below)
- Create: `services/webPeopleSearch/enrich.ts`
- Create: `services/webPeopleSearch/cache.ts`
- Create: `services/webPeopleSearch/index.ts` (public surface)
- Test: `services/__tests__/webPeopleSearch.cache.test.ts`, `services/__tests__/webPeopleSearch.search.test.ts`

**Interfaces:**
- Produces:

```typescript
// index.ts — the ONLY entry point callers import.
export class WebSearchCapError extends Error {}      // daily cap hit → route returns 429
export class WebSearchNotConfiguredError extends Error {} // missing API key → 503
export async function searchWebPeople(
  deps: { supabase: SupabaseClient },
  opts: { query: string; provider?: WebSearchProvider; nocache?: boolean },
): Promise<WebPeopleSearchResult>;
export { normalizeQuery } from "./cache";
// enrich.ts (also used by Task 5's image persistence)
export interface WikipediaImages { thumbnail: string | null; original: string | null; }
export async function fetchWikipediaImages(wikiUrl: string): Promise<WikipediaImages>;
export async function fetchWikipediaImagesByName(name: string): Promise<WikipediaImages>;
export async function enrichPeopleImages(people: WebPerson[]): Promise<WebPerson[]>;
// cache.ts
export function normalizeQuery(q: string): string; // lowercase, trim, strip leading @, collapse ws
```

- [ ] **Step 1: provider.ts** — port from PR #1599 (`git show origin/feature/search-overlay-web-people:pages/api/v2/search/web-people.ts` is the source of truth; the SYSTEM_PROMPT must be copied **verbatim**, lines 91–119 of that file):

```typescript
// services/webPeopleSearch/provider.ts
import OpenAI from "openai";
import { createClaudeCompletion } from "@/utils/claudeClient";
import type { WebPerson, WebSearchProvider } from "./types";
import { parseLlmPeople } from "./parse";
import { WebSearchNotConfiguredError } from "./errors";

const HAIKU_MODEL = "claude-haiku-4-5-20251001";
const OPENAI_MODEL = "gpt-5.4-nano";

const SYSTEM_PROMPT = `You are a research assistant for a podcast discovery platform. Given a user query (a person's name, possibly prefixed with @ for an X/Twitter handle), use web search to identify 1-5 real people who best match.

For each person, return:
- name: their full real name
- headline: a 4-8 word disambiguator (role + notable affiliation). Examples:
    "CEO of OpenAI"
    "AI researcher, co-founder of Google Brain"
    "Senior engineer at Stripe, ex-Meta"
    "Indie writer, Substack 'Slow Boring'"
  Do NOT restate the name. Do NOT use full sentences. Just the identifying snippet.
- image_url: a direct https URL to a headshot/profile photo you confidently verified belongs to this person. STRONGLY prefer hotlink-friendly sources, in this order:
    1. Their X/Twitter profile image on pbs.twimg.com (check the actual profile)
    2. The person's personal or organizational website headshot
    3. Wikipedia thumbnail (upload.wikimedia.org) — LAST RESORT, as it is frequently rate-limited
  Must end in a common image extension (.jpg/.jpeg/.png/.webp) OR come from pbs.twimg.com. Omit if you are not confident.
- profiles: array of verified social/reference profiles with { platform, url, handle? }

Supported platforms: "x" (Twitter/X), "linkedin", "instagram", "wikipedia", "wikidata", "github", "youtube", "website", "other".

Rules:
- Only include profiles you are confident belong to this specific person. Skip uncertain links.
- Prefer authoritative sources (Wikipedia, Wikidata, personal site, verified X) over secondary ones.
- If the query clearly refers to a single well-known person (e.g. "Sam Altman"), return just that person — do not pad with unrelated namesakes.
- If genuinely ambiguous, return up to 5 candidates ordered by prominence, each with a headline crisp enough to tell them apart at a glance.
- Return at most 5 profiles per person.
- "handle" (without @) for x/instagram/github/youtube; omit for wikipedia/wikidata/linkedin/website.

Output ONLY a JSON object matching this shape, with no markdown fences, no prose, no commentary:

{"people": [{"name": "...", "headline": "...", "image_url": "https://...", "profiles": [{"platform": "x", "url": "https://x.com/...", "handle": "..."}]}]}

If you cannot confidently identify anyone, return {"people": []}.`; // VERBATIM from PR #1599 web-people.ts:91-119

export async function callProvider(
  q: string,
  provider: WebSearchProvider,
): Promise<{ people: WebPerson[]; llmMs: number }> {
  const t0 = Date.now();
  let text: string;
  if (provider === "openai") {
    if (!process.env.OPENAI_API_KEY) throw new WebSearchNotConfiguredError("OPENAI_API_KEY");
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: OPENAI_MODEL,
      instructions: SYSTEM_PROMPT,
      input: `Query: ${q}`,
      tools: [{ type: "web_search_preview" }],
      max_output_tokens: 2048,
      reasoning: { effort: "low" },
    });
    text = (response as { output_text?: string }).output_text ?? "";
  } else {
    if (!process.env.ANTHROPIC_API_KEY) throw new WebSearchNotConfiguredError("ANTHROPIC_API_KEY");
    const result = await createClaudeCompletion({
      model: HAIKU_MODEL,
      system: SYSTEM_PROMPT,
      user: `Query: ${q}`,
      webSearch: true,
      maxTokens: 2048,
    });
    text = result.text;
  }
  return { people: parseLlmPeople(text), llmMs: Date.now() - t0 };
}
```

(Put the two error classes in `services/webPeopleSearch/errors.ts` — two-line file — so provider.ts/cache.ts/index.ts share them without cycles.)

- [ ] **Step 2: enrich.ts** — port of #1599's wiki enrichment (web-people.ts:195–245) with ONE change: return **both** `thumbnail` and `original` (`data.originalimage?.source`) so Task 5 reuses the same call for create-time HD images. `enrichPeopleImages` keeps #1599 semantics exactly: prefer the wiki **thumbnail** for display `image_url`, fall back to the LLM's guess.

```typescript
// services/webPeopleSearch/enrich.ts
import type { WebPerson } from "./types";

export interface WikipediaImages {
  thumbnail: string | null;
  original: string | null;
}

const NONE: WikipediaImages = { thumbnail: null, original: null };

/** Wikipedia REST summary lookup — more reliable than LLM-supplied URLs.
 *  All failures → nulls (enrichment is best-effort, never throws). */
export async function fetchWikipediaImages(wikiUrl: string): Promise<WikipediaImages> {
  try {
    const u = new URL(wikiUrl);
    if (!u.hostname.endsWith("wikipedia.org")) return NONE;
    const titleMatch = u.pathname.match(/^\/wiki\/(.+)$/);
    if (!titleMatch) return NONE;
    const title = decodeURIComponent(titleMatch[1]);
    const lang = u.hostname.split(".")[0] || "en";
    const apiUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    const res = await fetch(apiUrl, {
      // Wikimedia UA policy requires a contact URL.
      headers: { "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return NONE;
    const data = (await res.json()) as {
      thumbnail?: { source?: string };
      originalimage?: { source?: string };
    };
    return {
      thumbnail: data.thumbnail?.source ?? null,
      original: data.originalimage?.source ?? null,
    };
  } catch {
    return NONE;
  }
}

/** For when the model didn't include a wiki URL but the person likely has a page. */
export async function fetchWikipediaImagesByName(name: string): Promise<WikipediaImages> {
  const slug = name.trim().replace(/\s+/g, "_");
  return fetchWikipediaImages(`https://en.wikipedia.org/wiki/${slug}`);
}

/** Display enrichment (#1599 semantics): prefer the verifiable Wikipedia
 *  thumbnail over the LLM's guessed image_url; keep the guess as fallback. */
export async function enrichPeopleImages(people: WebPerson[]): Promise<WebPerson[]> {
  return Promise.all(
    people.map(async (person) => {
      const wikiProfile = person.profiles.find((p) => p.platform === "wikipedia");
      const images = wikiProfile
        ? await fetchWikipediaImages(wikiProfile.url)
        : await fetchWikipediaImagesByName(person.name);
      if (!images.thumbnail) return person;
      return { ...person, image_url: images.thumbnail };
    }),
  );
}
```

- [ ] **Step 3: cache.ts**

```typescript
// services/webPeopleSearch/cache.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CachedWebPerson, WebSearchProvider } from "./types";

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function normalizeQuery(q: string): string {
  return q.toLowerCase().trim().replace(/^@/, "").replace(/\s+/g, " ");
}

export interface CacheRow {
  id: string;
  query_normalized: string;
  provider: WebSearchProvider;
  results: CachedWebPerson[];
  expires_at: string;
}

export async function readCache(sb: SupabaseClient, qn: string): Promise<CacheRow | null> {
  const { data } = await sb
    .from("web_people_searches")
    .select("id, query_normalized, provider, results, expires_at, hit_count")
    .eq("query_normalized", qn)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!data) return null;
  // Best-effort hit accounting — never blocks the read.
  void sb.from("web_people_searches")
    .update({ hit_count: (data.hit_count ?? 0) + 1, last_hit_at: new Date().toISOString() })
    .eq("id", data.id)
    .then(() => undefined, () => undefined);
  return data as CacheRow;
}

/** Upsert on query_normalized. created_at is ALWAYS re-stamped: it means
 *  "when this result set was generated", which makes rows-created-today the
 *  daily LLM-call meter (spec §9). */
export async function writeCache(
  sb: SupabaseClient, qn: string, provider: WebSearchProvider, results: CachedWebPerson[],
): Promise<CacheRow> {
  const now = new Date();
  const { data, error } = await sb
    .from("web_people_searches")
    .upsert(
      {
        query_normalized: qn,
        provider,
        results,
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + CACHE_TTL_MS).toISOString(),
      },
      { onConflict: "query_normalized" },
    )
    .select("id, query_normalized, provider, results, expires_at")
    .single();
  if (error) throw new Error(`web_people_searches upsert: ${error.message}`);
  return data as CacheRow;
}

export async function countSearchesToday(sb: SupabaseClient): Promise<number> {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const { count } = await sb
    .from("web_people_searches")
    .select("id", { count: "exact", head: true })
    .gte("created_at", startOfDay.toISOString());
  return count ?? 0;
}
```

- [ ] **Step 4: index.ts orchestrator**

```typescript
// services/webPeopleSearch/index.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WebPeopleSearchResult, WebSearchProvider, CachedWebPerson } from "./types";
import { normalizeQuery, readCache, writeCache, countSearchesToday } from "./cache";
import { callProvider } from "./provider";
import { enrichPeopleImages } from "./enrich";
import { personKey } from "./personKey";
import { WebSearchCapError, WebSearchNotConfiguredError } from "./errors";

export { WebSearchCapError, WebSearchNotConfiguredError };
export { normalizeQuery };
export type { WebPeopleSearchResult, CachedWebPerson, WebSearchProvider } from "./types";

const DEFAULT_DAILY_CAP = 2000;

// Per-instance in-flight coalescing: identical concurrent queries share one
// LLM call (spec D1). Cross-instance duplicates are rare and accepted — the
// cache row settles them.
const inFlight = new Map<string, Promise<WebPeopleSearchResult>>();

export async function searchWebPeople(
  deps: { supabase: SupabaseClient },
  opts: { query: string; provider?: WebSearchProvider; nocache?: boolean },
): Promise<WebPeopleSearchResult> {
  const qn = normalizeQuery(opts.query);
  const provider: WebSearchProvider = opts.provider ?? "anthropic";

  if (!opts.nocache) {
    const hit = await readCache(deps.supabase, qn);
    if (hit) {
      return { search_id: hit.id, query: qn, provider: hit.provider, people: hit.results, cached: true };
    }
    const pending = inFlight.get(qn);
    if (pending) return pending;
  }

  const run = (async () => {
    const cap = Number(process.env.WEB_PEOPLE_SEARCH_DAILY_CAP ?? DEFAULT_DAILY_CAP);
    if ((await countSearchesToday(deps.supabase)) >= cap) {
      throw new WebSearchCapError("daily web search cap reached");
    }
    const { people } = await callProvider(qn, provider);
    const enriched = await enrichPeopleImages(people);
    const withKeys: CachedWebPerson[] = enriched.map((p) => ({ ...p, person_key: personKey(p) }));
    const row = await writeCache(deps.supabase, qn, provider, withKeys);
    return { search_id: row.id, query: qn, provider, people: withKeys, cached: false };
  })();

  inFlight.set(qn, run);
  try {
    return await run;
  } finally {
    inFlight.delete(qn);
  }
}
```

- [ ] **Step 5: Tests** (mocked supabase builder-chain per house pattern — see `services/__tests__/` siblings for the mock shape; mock `./provider` and `./enrich` with jest.mock):
  - cache hit → provider NOT called, `cached: true`, `search_id` = row id.
  - cache miss → provider called once, `writeCache` row returned, people carry `person_key`.
  - two concurrent identical queries (`Promise.all`) → provider called ONCE (coalescing).
  - `countSearchesToday` ≥ cap → rejects with `WebSearchCapError`, provider not called.
  - `nocache: true` skips the read.
  - Run: `npx jest services/__tests__/webPeopleSearch --silent` → PASS. `npx tsc --noEmit` clean.
- [ ] **Step 6: Commit** — `feat(webPeopleSearch): provider callers, wiki enrichment, supabase cache, orchestrator`

---

### Task 4: `GET /api/v2/search/web-people` route (thin) + image-proxy UA fix

**Files:**
- Create: `pages/api/v2/search/web-people.ts`
- Modify: `pages/api/v2/image-proxy.ts` (UA fix, one hunk)
- Test: `services/__tests__/webPeopleSearch.route.test.ts` (schema + error-mapping units — the route's decision core is the service, already covered; no handler harness exists in this repo)

**Interfaces:**
- Produces: `GET /api/v2/search/web-people?q=<2..80 chars>[&provider=openai|anthropic][&nocache=1]` → envelope with `data: WebPeopleSearchResult`. Errors: 400 invalid q; 503 `web_people_search_disabled` / `web_people_search_not_configured`; 429 `web_people_search_cap`; 500 `web_people_search_failed`. Consumed by Task 8's hook.

- [ ] **Step 1: Route**

```typescript
// pages/api/v2/search/web-people.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import {
  searchWebPeople, WebSearchCapError, WebSearchNotConfiguredError,
} from "@/services/webPeopleSearch";

const QuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
  provider: z.enum(["openai", "anthropic"]).optional(),
  nocache: z.union([z.literal("1"), z.literal("true")]).optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 15, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED !== "true") {
    return res.status(503).json(
      errorResponse("web_people_search_disabled", "Web search is currently unavailable."),
    );
  }

  const parsed = QuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json(
      errorResponse("invalid_query", "Please enter at least 2 characters to search."),
    );
  }

  try {
    const result = await searchWebPeople(
      { supabase: createBackendServiceRoleClient() },
      {
        query: parsed.data.q,
        provider: parsed.data.provider,
        // nocache is a debugging affordance — never honored in production.
        nocache: process.env.NODE_ENV !== "production" && !!parsed.data.nocache,
      },
    );
    return res.status(200).json(successResponse(result));
  } catch (e) {
    if (e instanceof WebSearchCapError) {
      return res.status(429).json(
        errorResponse("web_people_search_cap", "We've hit today's web search limit — try again tomorrow."),
      );
    }
    if (e instanceof WebSearchNotConfiguredError) {
      return res.status(503).json(
        errorResponse("web_people_search_not_configured", "Web search is currently unavailable."),
      );
    }
    console.error("web-people search failed:", e);
    return res.status(500).json(
      errorResponse("web_people_search_failed", "Couldn't search the web right now — please try again."),
    );
  }
}
```

- [ ] **Step 2: image-proxy UA fix** — in `pages/api/v2/image-proxy.ts`, the fetch headers:

```diff
-        "User-Agent": "dLogos/1.0",
+        // UA includes contact URL so upstream hosts that require it
+        // (e.g. upload.wikimedia.org under Wikimedia's UA policy) accept us.
+        "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)",
```

- [ ] **Step 3: Unit-test the exported QuerySchema** (export it from the route) — accepts `{q:"sam altman"}`, rejects `{q:"s"}`, rejects 81 chars, accepts provider variants. Run focused jest → PASS; `npx tsc --noEmit` clean.
- [ ] **Step 4: Commit** — `feat(api): GET /api/v2/search/web-people — env-gated, capped, cache-backed; image-proxy Wikimedia UA fix`

---

### Task 5: `createProfileFromWebPerson` — dedupe, insert, image persistence, ES index

**Files:**
- Modify: `services/nomineeProfileService.ts` (append; follow the file's existing `createBackendServiceRoleClient()` pattern)
- Test: `services/__tests__/createProfileFromWebPerson.test.ts`

**Interfaces:**
- Consumes: `CachedWebPerson` (Task 2), `fetchWikipediaImages`/`fetchWikipediaImagesByName` (Task 3), existing `getProfileByXHandle`, `formatTwitterHandle`, `elasticsearchService.indexSpeaker`.
- Produces:

```typescript
export interface CreateFromWebInput {
  person: CachedWebPerson;
  provenance: { query: string; provider: string };
  force?: boolean;
}
// Return type is the CANONICAL CreateFromWebData from
// services/webPeopleSearch/types.ts (defined once in Task 2; type-only import
// here — {created, profile: NomineeProfile | null, existing_candidates?}).
// profile === null ⇔ existing_candidates returned.
export async function createProfileFromWebPerson(input: CreateFromWebInput): Promise<CreateFromWebData>;
```

- [ ] **Step 1: Write the failing tests** — mock `@/services/backendAuthService` (builder-chain), `@/services/elasticsearchService` (`indexSpeaker: jest.fn().mockResolvedValue({success:true})`), `@/services/webPeopleSearch/enrich`, and `global.fetch`. Cases:
  1. person has X profile whose handle matches an existing row → returns `{created:false, profile: existing}`; NO insert.
  2. person has wikidata profile (`https://www.wikidata.org/wiki/Q42`) matching `wikidata_metadata->>wikidata_id` → existing returned, no insert.
  3. no handle/QID match, name-candidate lookup returns 2 rows, `force` unset → `{created:false, profile:null, existing_candidates:[2 rows]}`; no insert.
  4. same but `force:true` → insert happens; `web_search_metadata` stamped with `{query, person_key, provider, searched_at, source_profiles}`; `social_links` mapped (`x→"X"`, `wikipedia→"Wikipedia"` etc., `other` skipped); `bio` = headline.
  5. insert races 23505 with a canonical handle → returns the winner row, `created:false`.
  6. image chain: wiki original 200 `image/jpeg` under 5 MB → storage `upload("web/<slug>.jpg", …, {contentType, upsert:true})` called and `image_url` updated to the public URL.
  7. image fetch fails / wrong content-type / >5 MB → profile still returned, `image_url` stays null, no throw.
  8. ES index rejects → still returns the profile (best-effort).

- [ ] **Step 2: Run to verify failure**, then **Step 3: Implement**:

```typescript
// ── PR 3: web-search create bridge ───────────────────────────────────────────

const SOCIAL_NAME: Partial<Record<string, string>> = {
  x: "X", linkedin: "LinkedIn", instagram: "Instagram", wikipedia: "Wikipedia",
  wikidata: "Wikidata", github: "GitHub", youtube: "YouTube", website: "Website",
}; // matches the Wikidata-import convention (scripts/import-wikidata-speakers buildSocialLinks)

function socialLinksFromProfiles(profiles: CachedWebPerson["profiles"]) {
  return profiles
    .filter((p) => SOCIAL_NAME[p.platform])
    .map((p) => ({ name: SOCIAL_NAME[p.platform]!, url: p.url }));
}

function wikidataIdFromProfiles(profiles: CachedWebPerson["profiles"]): string | null {
  const wd = profiles.find((p) => p.platform === "wikidata");
  const m = wd?.url.match(/\/(Q\d+)\b/);
  return m ? m[1] : null;
}

export async function createProfileFromWebPerson(input: CreateFromWebInput): Promise<CreateFromWebData> {
  const { person, provenance, force } = input;
  const sb = createBackendServiceRoleClient();

  // 1. Deterministic dedupe: x_handle (trigger-normalized, unique-indexed).
  const xProfile = person.profiles.find((p) => p.platform === "x");
  const canonical = formatTwitterHandle(
    xProfile?.handle ?? xProfile?.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/)?.[1] ?? null,
  );
  if (canonical) {
    const existing = await getProfileByXHandle(canonical);
    if (existing) return { created: false, profile: existing };
  }

  // 2. Deterministic dedupe: wikidata id (idx_profiles_wikidata_id).
  const qid = wikidataIdFromProfiles(person.profiles);
  if (qid) {
    const { data } = await sb.from("profiles").select(PROFILE_COLUMNS)
      .eq("wikidata_metadata->>wikidata_id", qid).limit(1).maybeSingle();
    if (data) return { created: false, profile: data as NomineeProfile };
  }

  // 3. Candidate check: case-insensitive exact name match (spec D4.2).
  const nameParts = person.name.trim().replace(/\s+/g, " ").split(" ");
  const [first, ...rest] = nameParts;
  if (!force) {
    let q = sb.from("profiles").select(PROFILE_COLUMNS).ilike("first_name", first).limit(5);
    if (rest.length) q = q.ilike("last_name", rest.join(" "));
    const { data: candidates } = await q;
    if (candidates && candidates.length > 0) {
      return { created: false, profile: null, existing_candidates: candidates as NomineeProfile[] };
    }
  }

  // 4. Insert the reserved profile. Slug is trigger-generated; the
  //    handle_x_profile_lookup trigger backstops image/follower enrichment
  //    for X-having rows (fill-NULL-only).
  const { data: inserted, error } = await sb.from("profiles").insert({
    x_handle: canonical,          // null for X-less people
    first_name: first || null,
    last_name: rest.join(" ") || null,
    bio: person.headline || null,
    profile_type: "reserved",
    node_type: "kol",
    social_links: socialLinksFromProfiles(person.profiles),
    web_search_metadata: {
      query: provenance.query,
      person_key: person.person_key,
      provider: provenance.provider,
      searched_at: new Date().toISOString(),
      source_profiles: person.profiles,
    },
  }).select(PROFILE_COLUMNS).single();
  if (error) {
    if (canonical && (error as { code?: string }).code === "23505") {
      const winner = await getProfileByXHandle(canonical);
      if (winner) return { created: false, profile: winner };
    }
    throw new Error(`createProfileFromWebPerson: ${error.message}`);
  }
  let profile = inserted as NomineeProfile;

  // 5. Best-effort image persistence (spec D5) — a failure never blocks creation.
  try {
    const stored = await persistWebPersonImage(sb, profile.slug, person);
    if (stored) {
      const { data: updated } = await sb.from("profiles")
        .update({ image_url: stored }).eq("id", profile.id).select(PROFILE_COLUMNS).single();
      if (updated) profile = updated as NomineeProfile;
    }
  } catch (e) {
    console.error("web-person image persistence failed (non-fatal):", e);
  }

  // 6. Best-effort ES index — the row is the source of truth; drift heals via sync.
  try {
    await elasticsearchService.indexSpeaker({ ...profile, id: profile.id } as never);
  } catch (e) {
    console.error("web-person ES index failed (non-fatal):", e);
  }

  return { created: true, profile };
}

const IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
};
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Resolution order (spec D5): Wikipedia originalimage → LLM-supplied URL.
 *  Fetch server-side, whitelist content-type, cap 5 MB, upload to the public
 *  speaker-profile-images bucket at web/{slug}.{ext}; return the storage URL. */
async function persistWebPersonImage(
  sb: SupabaseClient, slug: string, person: CachedWebPerson,
): Promise<string | null> {
  const wiki = person.profiles.find((p) => p.platform === "wikipedia");
  const wikiImages = wiki
    ? await fetchWikipediaImages(wiki.url)
    : await fetchWikipediaImagesByName(person.name);
  const candidates = [wikiImages.original, person.image_url].filter(Boolean) as string[];

  for (const url of candidates) {
    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)" },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) continue;
      const mime = resp.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
      const ext = IMAGE_MIME_EXT[mime];
      if (!ext) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.byteLength > IMAGE_MAX_BYTES) continue;
      const storagePath = `web/${slug}.${ext}`;
      const { error } = await sb.storage
        .from("speaker-profile-images")
        .upload(storagePath, buf, { contentType: mime, upsert: true });
      if (error) continue;
      return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/speaker-profile-images/${storagePath}`;
    } catch {
      continue;
    }
  }
  return null;
}
```

Imports to add at the top of the file: `elasticsearchService` from `@/services/elasticsearchService`, `fetchWikipediaImages, fetchWikipediaImagesByName` from `@/services/webPeopleSearch/enrich`, `CachedWebPerson` + `CreateFromWebData` types from `@/services/webPeopleSearch/types`, `SupabaseClient` type.

- [ ] **Step 4: Run tests → PASS**; `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** — `feat(profiles): createProfileFromWebPerson — dedupe chain, storage-persisted image, ES index`

---

### Task 6: `POST /api/v2/profiles/from-web-search` route

**Files:**
- Create: `pages/api/v2/profiles/from-web-search.ts`
- Test: extend `services/__tests__/createProfileFromWebPerson.test.ts` with the route's exported `BodySchema` cases (uuid check, person_key length)

**Interfaces:**
- Produces: `POST {search_id: uuid, person_key: string, force?: boolean}` → envelope `data: CreateFromWebData`. Errors: 400 `invalid_body`; 404 `web_search_not_found` (row or person_key missing); 410 `web_search_expired`; 503 disabled; 500 `nominee_create_failed`. Consumed by Task 8's mutation hook.
- Security precedent: `pages/api/v2/batch-vote-status.ts` — a public POST wrapped in `withPublicReadApi` (engage runs pre-auth under `deferAuthUntilSubmit`); rate limit tightened to 10/min.

- [ ] **Step 1: Route**

```typescript
// pages/api/v2/profiles/from-web-search.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { createProfileFromWebPerson } from "@/services/nomineeProfileService";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";

export const BodySchema = z.object({
  search_id: z.string().uuid(),
  person_key: z.string().min(8).max(64),
  force: z.boolean().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 10, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED !== "true") {
    return res.status(503).json(
      errorResponse("web_people_search_disabled", "Web search is currently unavailable."),
    );
  }

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_body", "That request wasn't valid — please search again."));
  }
  const { search_id, person_key, force } = parsed.data;

  const sb = createBackendServiceRoleClient();
  const { data: row } = await sb
    .from("web_people_searches")
    .select("id, query_normalized, provider, results, expires_at")
    .eq("id", search_id)
    .maybeSingle();

  if (!row) {
    return res.status(404).json(
      errorResponse("web_search_not_found", "That search is no longer available — please search again."),
    );
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    // Spec D3: expired cache → 410; the client re-runs the search.
    return res.status(410).json(
      errorResponse("web_search_expired", "That search expired — please search again."),
    );
  }
  const person = (row.results as CachedWebPerson[]).find((p) => p.person_key === person_key);
  if (!person) {
    return res.status(404).json(
      errorResponse("web_search_not_found", "That person is no longer available — please search again."),
    );
  }

  try {
    const result = await createProfileFromWebPerson({
      person,
      provenance: { query: row.query_normalized, provider: row.provider },
      force,
    });
    const message = result.existing_candidates?.length
      ? "We found existing profiles that may match."
      : result.created
        ? "Added to dLogos — you can nominate them now."
        : "They're already on dLogos.";
    return res.status(200).json(successResponse(result, message));
  } catch (e) {
    console.error("from-web-search create failed:", e);
    return res.status(500).json(
      errorResponse("nominee_create_failed", "Couldn't add that person right now — please try again."),
    );
  }
}
```

- [ ] **Step 2: BodySchema tests** (rejects non-uuid search_id, 7-char person_key; accepts valid + force). Focused jest → PASS; tsc clean.
- [ ] **Step 3: Commit** — `feat(api): POST /api/v2/profiles/from-web-search — cache-referenced nominee creation`

---

### Task 7: Query keys, hooks, analytics constants

**Files:**
- Modify: `lib/queryKeys.ts` (append `webPeopleKeys`)
- Modify: `constants/analyticsEvents.ts` (add `webPeopleSearch` group + migrate the `engage_quick_vote:created` literal — see Task 9)
- Create: `hooks/queries/useWebPeopleSearch.ts`
- Create: `hooks/queries/useCreateNomineeFromWeb.ts`
- Test: `hooks/queries/__tests__/useWebPeopleSearch.test.tsx` (renderHook + mocked fetch, following `hooks/queries/__tests__/useEpisodeSaves.test.tsx` harness)

**Interfaces:**
- Produces:

```typescript
// lib/queryKeys.ts
export const webPeopleKeys = {
  search: (q: string) => ["webPeople", "search", q] as const,
} as const;

// constants/analyticsEvents.ts — inside ANALYTICS_EVENTS
/** Web people search (general-purpose nominations PR 3). Captured at the
 *  TanStack chokepoints in hooks/queries/useWebPeopleSearch.ts /
 *  useCreateNomineeFromWeb.ts — never per-CTA. */
webPeopleSearch: {
  /** A web search actually hit the network (cache hits within a session don't re-fire). */
  performed: "web_people_search_v1:performed",
  /** A web result became a profiles row (props: surface, person_key, has_x_handle). */
  nomineeCreated: "web_people_search_v1:nominee_created",
},

// hooks
export function useWebPeopleSearch(
  query: string,
  opts: { enabled: boolean; surface: "engage_picker" | "search_overlay" },
): UseQueryResult<WebPeopleSearchResult>;
export function useCreateNomineeFromWeb(): UseMutationResult<
  CreateFromWebData, Error,
  { search_id: string; person_key: string; force?: boolean; surface: string }
>;
```

- [ ] **Step 1: useWebPeopleSearch**

```typescript
// hooks/queries/useWebPeopleSearch.ts
import { useQuery } from "@tanstack/react-query";
import { webPeopleKeys } from "@/lib/queryKeys";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { WebPeopleSearchResult } from "@/services/webPeopleSearch/types";

function normalizeClientQuery(q: string): string {
  return q.toLowerCase().trim().replace(/^@/, "").replace(/\s+/g, " ");
}

/** Web-people search over GET /api/v2/search/web-people.
 *  - queryFn consumes TanStack's AbortSignal → superseded queries cancel (spec D1).
 *  - Long staleTime: back-and-forth typing within a session is free.
 *  - retry: false — a 7-10s LLM call must not silently triple.
 *  - The performed event fires INSIDE queryFn: it counts network searches,
 *    not cache replays (the chokepoint).  */
export function useWebPeopleSearch(
  query: string,
  opts: { enabled: boolean; surface: "engage_picker" | "search_overlay" },
) {
  const normalized = normalizeClientQuery(query);
  return useQuery<WebPeopleSearchResult>({
    queryKey: webPeopleKeys.search(normalized),
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/v2/search/web-people?q=${encodeURIComponent(normalized)}`, { signal });
      const body = await res.json();
      if (!res.ok || !body?.success || !body.data) {
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      const data = body.data as WebPeopleSearchResult;
      captureEvent(ANALYTICS_EVENTS.webPeopleSearch.performed, {
        query: normalized,
        surface: opts.surface,
        result_count: data.people.length,
        cached: data.cached,
        provider: data.provider,
      });
      return data;
    },
    enabled: opts.enabled && normalized.length >= 4,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
  });
}
```

- [ ] **Step 2: useCreateNomineeFromWeb**

```typescript
// hooks/queries/useCreateNomineeFromWeb.ts
import { useMutation } from "@tanstack/react-query";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { CreateFromWebData } from "@/services/webPeopleSearch/types";

export function useCreateNomineeFromWeb() {
  return useMutation<
    CreateFromWebData, Error,
    { search_id: string; person_key: string; force?: boolean; surface: string }
  >({
    mutationFn: async ({ search_id, person_key, force }) => {
      const res = await fetch("/api/v2/profiles/from-web-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ search_id, person_key, ...(force ? { force } : {}) }),
      });
      const body = await res.json();
      if (!body?.success) throw new Error(body?.error || `HTTP ${res.status}`);
      return body.data as CreateFromWebData;
    },
    onSuccess: (data, vars) => {
      if (data.created && data.profile) {
        captureEvent(ANALYTICS_EVENTS.webPeopleSearch.nomineeCreated, {
          surface: vars.surface,
          person_key: vars.person_key,
          has_x_handle: !!data.profile.x_handle,
        });
      }
    },
  });
}
```

- [ ] **Step 3: Hook test** — renderHook with QueryClientProvider wrapper + mocked `global.fetch`: (a) disabled/`q` under 4 chars → no fetch; (b) success unwraps envelope and fires `captureEvent` once (mock `@/utils/analytics`); (c) `success:false` body → error state, no retry. Focused jest → PASS.
- [ ] **Step 4: Commit** — `feat(hooks): useWebPeopleSearch + useCreateNomineeFromWeb — TanStack, analytics chokepoints`

---

### Task 8: `WebPersonCard` + shared `WebPeopleResults` section + Storybook

**Files:**
- Create: `components/engage/WebPersonCard.tsx`
- Create: `components/engage/WebPersonCard.stories.tsx`
- Create: `components/engage/WebPeopleResults.tsx`

**Interfaces:**
- Consumes: Task 7 hooks; `getProxiedImageUrl` (`@/utils/imageProxy`); `UserIdentity`; #1599's card markup (source: `git show origin/feature/search-overlay-web-people:components/SearchOverlay.tsx` lines ~1100-1202 — initials-gradient avatar, proxied image with onError hide, headline, platform pills via lucide icons).
- Produces:

```typescript
// WebPersonCard.tsx
export interface WebPersonCardProps {
  person: CachedWebPerson;
  onSelect: () => void;
  isCreating: boolean;
  showProfileLinks?: boolean; // pills open external tabs; default true
}
// WebPeopleResults.tsx — the ONE shared surface component (both mounts).
export interface WebPeopleResultsProps {
  query: string;               // raw input text; hook normalizes
  enabled: boolean;            // surface-computed gating (Task 9/10 own the rules)
  surface: "engage_picker" | "search_overlay";
  onResolved: (identity: UserIdentity) => void; // fires with the created/picked profile
}
```

- [ ] **Step 1: WebPersonCard** — port the #1599 card: 10x10 rounded-full initials fallback (`bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-gold2`), absolutely-positioned `<img src={getProxiedImageUrl(person.image_url)}>` with `onError` hide, name + `@handle` (when an x profile exists), headline line, platform pills (`WEB_PLATFORM_META` map with lucide `Globe/Linkedin/Instagram/BookOpen/Database/Github/Youtube/ExternalLink` icons, `e.stopPropagation()` on pill links). Whole card is a `<button>` firing `onSelect`; when `isCreating`, overlay a spinner and `disabled`.
- [ ] **Step 2: WebPeopleResults** — owns: `useWebPeopleSearch(query, {enabled, surface})`, `useCreateNomineeFromWeb()`, and the **candidate-picker state**:

```typescript
export function WebPeopleResults({ query, enabled, surface, onResolved }: WebPeopleResultsProps) {
  const search = useWebPeopleSearch(query, { enabled, surface });
  const create = useCreateNomineeFromWeb();
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<{ person: CachedWebPerson; existing: NomineeProfile[] } | null>(null);

  const toIdentity = (p: NomineeProfile): UserIdentity => ({
    id: p.id,
    slug: p.slug,
    first_name: [p.first_name, p.last_name].filter(Boolean).join(" "), // display name — matches TestVotePicker's handleClick convention
    bio: p.bio || "",
    image_url: p.image_url || "",
    x_handle: p.x_handle || "",
    discovery_source: "web_search",
  });

  const handleSelect = (person: CachedWebPerson, force = false) => {
    if (!search.data) return;
    setCreatingKey(person.person_key);
    create.mutate(
      { search_id: search.data.search_id, person_key: person.person_key, force, surface },
      {
        onSuccess: (data) => {
          if (data.existing_candidates?.length) {
            setCandidates({ person, existing: data.existing_candidates });
          } else if (data.profile) {
            onResolved(toIdentity(data.profile));
          }
        },
        onError: () => toast.error("Couldn't add that person right now — please try again."),
        onSettled: () => setCreatingKey(null),
      },
    );
  };
  // render: null when !enabled AND no data; "Searching the web…" skeleton
  // (two pulse rows, port from #1599) while search.isFetching; error → render
  // nothing (web search must never break the picker); results → WebPersonCard
  // list; candidates → "Already on dLogos — is this them?" panel listing
  // existing profiles (click → onResolved(toIdentity(existing))) + a
  // "No — create new profile" button → handleSelect(candidates.person, true).
}
```

Render section header exactly like #1599: `From the web` + `searching…` inline hint. Existing-candidate rows reuse `WebPersonCard`'s row layout with the profile's own image/initials.
- [ ] **Step 3: Story** — `components/engage/WebPersonCard.stories.tsx`: `title: "Engage/WebPersonCard"`, `tags: ["autodocs"]`, `Meta<typeof WebPersonCard>`; stories: `WithImage` (Unsplash mock URL), `InitialsFallback` (no image_url), `ManyPlatforms` (5 pills), `Creating` (`isCreating: true`).
- [ ] **Step 4:** `npx tsc --noEmit` clean; eslint on the three files. **Commit** — `feat(engage): WebPersonCard + shared WebPeopleResults section (create bridge UI)`

---

### Task 9: Engage vote-step wiring + vote source attribution

**Files:**
- Modify: `components/engage/TestVotePicker.tsx` (mount `WebPeopleResults` under the speaker results grid)
- Modify: `interfaces/petition.ts` (`UserIdentity` + transient `discovery_source`)
- Modify: `components/engage/postNominationSignature.ts` (migrate event literal → constant; add `source` prop)
- Modify: `constants/analyticsEvents.ts` (add the `engage` group housing the migrated literal)
- Test: extend `components/engage/__tests__/` if a TestVotePicker test exists (grep first); otherwise the postNominationSignature capture is covered by existing signin-callback tests staying green.

**Interfaces:**
- Consumes: `WebPeopleResults` (Task 8), `speakerIdentifier` (existing), `onSpeakerSelect` (existing prop).
- Produces: `UserIdentity.discovery_source?: "web_search"` — read ONLY by `postNominationSignature`'s captureEvent; never persisted.

- [ ] **Step 1: UserIdentity** — in `interfaces/petition.ts`, after `slug`:

```typescript
  /** Transient discovery attribution (e.g. "web_search" when the speaker was
   *  just created from a web-people result). Analytics-only — never persisted. */
  discovery_source?: "web_search";
```

- [ ] **Step 2: gating + mount in TestVotePicker.** Locate the speaker-results grid render. Add (mirroring the file's existing hand-rolled debounce pattern — see how `debouncedPodcastSearch` is built — with a **1200ms** delay per spec D1):

```typescript
const [webQuery, setWebQuery] = useState("");
useEffect(() => {
  const t = setTimeout(() => setWebQuery(speakerSearchTerm), 1200); // idle ≥1.2s (spec D1)
  return () => clearTimeout(t);
}, [speakerSearchTerm]);

const webSearchFlagOn = process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true";
// Auto-fire ONLY when: flag on, local search has settled (not loading) AND
// returned <3 matches, and the settled query is ≥4 chars (spec D1).
const webEnabled =
  webSearchFlagOn &&
  !isSpeakerSearchLoading &&
  speakerResults.length < 3 &&
  webQuery.trim().length >= 4 &&
  webQuery === speakerSearchTerm; // idle: debounced value has caught up
```

(Variable names `speakerSearchTerm` / `isSpeakerSearchLoading` / `speakerResults`: bind to the file's actual identifiers for the speaker search input, its SWR loading flag, and the rendered result list — read the file first; they are in the speaker-search section.)

Mount directly below the speaker grid, above "Show more":

```tsx
{webSearchFlagOn && (
  <WebPeopleResults
    query={webQuery}
    enabled={webEnabled}
    surface="engage_picker"
    onResolved={(identity) => onSpeakerSelect(identity)}
  />
)}
```

`onSpeakerSelect` with the full `{id, slug, first_name, bio, image_url, x_handle, discovery_source}` identity drops into the existing flow — podcast pick → auto-vote → comment → rally, unchanged (PR 2 made the chain id/slug-clean).

- [ ] **Step 3: vote source attribution + literal migration.** In `constants/analyticsEvents.ts` add:

```typescript
  /** Engage modal. quickVoteCreated is a pre-convention legacy name — kept
   *  verbatim for PostHog continuity (admin metrics + insights depend on it). */
  engage: {
    quickVoteCreated: "engage_quick_vote:created",
  },
```

In `components/engage/postNominationSignature.ts` (~line 151), replace the inline literal:

```typescript
    captureEvent(ANALYTICS_EVENTS.engage.quickVoteCreated, {
      podcast_id: podcastId,
      x_handle: identifier,
      ...(target.speaker.discovery_source ? { source: target.speaker.discovery_source } : {}),
    });
```

(add the `ANALYTICS_EVENTS` import; do NOT rename the event or the `x_handle` prop — it carries the slug-first identifier post-PR2, a known naming wart, tech-debt note in Task 10.)

Also update `components/admin/metrics/metricEvents.ts` IF it inlines the string (it does — line 13): import the constant instead.

- [ ] **Step 4:** `npx tsc --noEmit` clean; `npx jest components/engage __tests__/pages/auth --silent` → only pre-existing failures. eslint touched files.
- [ ] **Step 5: Commit** — `feat(engage): web-people section in vote picker — auto-fire guardrails, create-to-select, vote source attribution`

---

### Task 10: SearchOverlay "From the web" + Nominate CTA

**Files:**
- Modify: `components/SearchOverlay.tsx`
- Reference: #1599's overlay diff (`git show origin/feature/search-overlay-web-people:components/SearchOverlay.tsx`) for placement — but the state/fetch/JSX it hand-rolled is REPLACED by mounting `WebPeopleResults`.

**Interfaces:**
- Consumes: `WebPeopleResults` (Task 8), `engage.open` + `ENGAGE_INTENTS.START_CAMPAIGN` (already imported in the file for quick actions).

- [ ] **Step 1:** Add the section where #1599 placed it (after the local results sections). Gating mirrors the picker but keys off the overlay's own query + speakers-section results:

```tsx
{process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true" && (
  <div className={hasResults ? "mt-4 pt-4 border-t border-gray-200 dark:border-[#252525]" : ""}>
    <WebPeopleResults
      query={debouncedWebQuery}          // second 1200ms debounce on the overlay input, same pattern as Task 9
      enabled={!isSearching && speakerResults.length < 3 && debouncedWebQuery.trim().length >= 4}
      surface="search_overlay"
      onResolved={(identity) => {
        onClose();
        engage.open({
          intent: ENGAGE_INTENTS.START_CAMPAIGN,
          deferAuthUntilSubmit: true,
          initialSpeaker: identity,
        });
      }}
    />
  </div>
)}
```

(Bind `isSearching` / `speakerResults` to the overlay's actual local-search state names — read the file; #1599's diff shows the neighborhood. Add the `debouncedWebQuery` useEffect exactly like Task 9 Step 2.)

- [ ] **Step 2:** Delete nothing else — #1599's overlay code was never merged; there is nothing to remove on develop.
- [ ] **Step 3:** `npx tsc --noEmit` clean; eslint. Manual check note for QA: overlay → type an off-platform person → card → click → engage opens with them preselected.
- [ ] **Step 4: Commit** — `feat(search): "From the web" section in SearchOverlay — nominate CTA opens engage prefilled`

---

### Task 11: Env example, docs, tech-debt

**Files:**
- Modify: `.env.local.example`, `docs/analytics-events.md`, `docs/features/nominations-discovery/architecture.md`, `docs/tech-debt.md`

- [ ] **Step 1: .env.local.example** — under the OPENAI/ANTHROPIC block:

```bash
# WEB PEOPLE SEARCH (general-purpose nominations PR 3) — off unless "true".
# Same flag gates the API routes (authoritative) and the UI sections.
NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED=
# Max LLM-backed searches per UTC day across all users (default 2000 ≈ ≤$40/day).
WEB_PEOPLE_SEARCH_DAILY_CAP=
```

- [ ] **Step 2: docs/analytics-events.md** — new "Web people search" feature-set section: both events, their props (`query, surface, result_count, cached, provider` / `surface, person_key, has_x_handle`), chokepoint locations (hook queryFn / mutation onSuccess); note `engage_quick_vote:created` now lives in `ANALYTICS_EVENTS.engage.quickVoteCreated` and gained the optional `source` prop.
- [ ] **Step 3: architecture doc** — append a "PR 3 — web search + create bridge" section: pillars (server-trusted cache reference D3; profile-row-first), component table (service files, two routes, hooks, `WebPeopleResults`), the D1 auto-fire guardrail list, cost controls (§9), and a compact sequence diagram (condense the spec §5 mermaid to: fan → picker → GET search → cache/LLM → select → POST from-web-search → dedupe/insert/image/ES → speaker context → existing vote flow).
- [ ] **Step 4: tech-debt entries** (append, dated 2026-07-02, "General-purpose nominations — PR 3"):
  - Abandoned-selection residue: signature-less `profiles` rows from web creates are auditable via `web_search_metadata`; no GC sweep yet.
  - Fuzzy/ML entity resolution deferred (spec §11); the candidate check is exact-normalized-name only (case-insensitive `ilike`, no unaccent).
  - Provenance columns (`wikidata_metadata`, `web_search_metadata`) should consolidate into one sourced-provenance shape.
  - `engage_quick_vote:created` prop `x_handle` carries the slug-first identifier post-PR2 — misnamed, kept for PostHog continuity.
  - `services/nomineeProfileService.ts` keeps growing as a flat service — split per SOP (`services/nominee/` directory) when next touched heavily.
  - Cross-instance LLM-call duplication (in-flight coalescing is per-instance) — accepted; cache row settles it (spec §9).
- [ ] **Step 5: Commit** — `docs: PR3 env vars, analytics registration, architecture section, tech-debt`

---

### Task 12: Final review → push → PR → supersede #1599 (controller)

- [ ] Full statics from INSIDE the worktree: `npx tsc --noEmit`; `npx jest --silent` (tolerance: only the pre-existing PR-1-ledger failures); eslint (PR-flags) on all touched files; `node scripts/check-migration-order/run.mjs` (already-committed migration).
- [ ] Final whole-branch review (most capable model) over `81727a4e8..HEAD`; fix wave if needed. Focus points: (a) the create endpoint never reads person fields from the request body; (b) image fetch failure paths can't fail creation; (c) the picker's `webEnabled` can't fire while local search is still loading; (d) no inline event-name strings.
- [ ] Push; `gh pr create --base develop --title "feat: web people search + create-nominee bridge (general-purpose nominations PR 3)"`. Body must include:
  - Summary + spec link; **supersedes #1599** (UA fix + overlay UI carried over; route rebuilt as a service with a durable cache).
  - **Deploy note:** inert until `NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED=true` is set (Vercel env, per-environment). `WEB_PEOPLE_SEARCH_DAILY_CAP` optional (default 2000). Enable on preview/staging first.
  - Cost & abuse recap: 15/min search + 10/min create per IP, daily global cap, 7-day shared cache, in-flight coalescing, cache-referenced creation (no client-authored identities).
  - Staging QA script: flag on → engage picker → type a person with no X account (e.g. an academic) → "From the web" appears after local settles thin → select → profile created (check `web_search_metadata`, storage image at `web/<slug>.*`, ES doc) → podcast pick → auto-vote → comment → guest page renders at `/podcasts/<pod>/guests/<slug>` → repeat same person → dedupe returns the existing row → overlay path → Nominate CTA prefills engage. PostHog: `web_people_search_v1:*` events + `engage_quick_vote:created` with `source: "web_search"`.
- [ ] Comment + close #1599: superseded by this PR (link), UA fix and UI section carried over.

---

## Plan deviations from the spec (recorded)

- **Env flag renamed** `WEB_PEOPLE_SEARCH_ENABLED` → `NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED`: one flag readable by both the server routes (authoritative gate) and the client (skip rendering + skip the auto-fire entirely) — avoids a guaranteed 503 probe per engage session that a server-only flag would cost. Server checks remain authoritative.
- **Daily-cap accounting via `created_at` re-stamp on refresh:** the spec's cap counts "inserts"; expired-row refreshes also spend an LLM call, so `writeCache` upserts `created_at = now()` making rows-created-today ≡ LLM-calls-today. `hit_count`/`last_hit_at` still track read traffic.
- **`existing_candidates` returns `profile: null`** rather than a separate 409-style response — keeps the envelope's `success: true` (the request succeeded; the answer is "pick one or force"), matching how the UI consumes it as a normal state.
- **No pgTAP:** PR 3's migration is a plain service-role table + nullable column — no RPC behavior to pin. The jest suites carry the contract instead.
- **Shared `WebPeopleResults` component** (not in spec's inventory): both surfaces need identical skeleton/cards/candidate-panel/create logic; one component prevents the two mounts from drifting (same DRY rule as `useShare`).
- **`wikidata` index not re-created:** `idx_profiles_wikidata_id` has existed since migration `20260610100002`; the spec's "(indexed)" is already true.
