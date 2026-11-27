# AI Core (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `ops-runner` AI Core — a pluggable LLM provider wrapper, a prompt registry/assembly + management layer, a Zod-enforced structured-output helper, and a queued, dedup'd, pollable generation pipeline backed by a durable `background_jobs` table.

**Architecture:** Layered services in `ops-runner/` (Approach A): a middleware-wrapped provider registry; a prompt service over the `ai_prompts` table; a structured-output helper using prompt-and-parse + Zod validate with ≤2 retries; and a queued generation flow whose status/results persist to `background_jobs`. Zod schemas + a prompt registry are shared zero-dep-but-`zod` files under `schemas/seeding/` and `constants/ai_prompt_registry.ts`, importable by both the worker and the Next app.

**Tech Stack:** TypeScript, Express, `@supabase/supabase-js`, `@anthropic-ai/sdk`, `openai` (also used for xAI/Grok via custom baseURL), `zod`, `zod-to-json-schema`, Jest + ts-jest.

**Spec:** `docs/superpowers/specs/2026-06-16-ai-core-seeding-design.md`

**Conventions for every task:**
- Work from the worktree root `/mnt/files/Projects/dLogos Worktrees/seeding_service`.
- Worker commands run **inside** `ops-runner/`: `cd ops-runner && npm test`, `npm run typecheck`.
- Worker tests live in `ops-runner/src/__tests__/` (jest `testMatch` only picks up `**/src/__tests__/**/*.test.ts`).
- Each PR is a separate branch off `feature/seeding_service` and its own pull request. Commit frequently within a PR.

---

## PR 1 — Shared schemas + prompt registry + tsconfig wiring

Branch: `feature/ai-core-shared-schemas`

### File structure (PR 1)

- Create: `schemas/seeding/whyThisMatters.ts` — `WhyThisMattersSchema` + type
- Create: `schemas/seeding/topicsQuestions.ts` — `TopicsQuestionsSchema` + type
- Create: `schemas/seeding/index.ts` — re-exports section schemas
- Create: `constants/ai_prompt_registry.ts` — `promptRegistry` + `PromptKey`
- Modify: `ops-runner/tsconfig.json` — include shared dirs, relax `rootDir`
- Modify: `.vercelignore` — ensure `schemas/` and `constants/` not excluded
- Create: `ops-runner/src/__tests__/promptRegistry.test.ts`

---

### Task 1: Wire shared paths into the worker's tsconfig

**Files:**
- Modify: `ops-runner/tsconfig.json`
- Modify: `.vercelignore`

- [ ] **Step 1: Inspect `.vercelignore`**

Run: `grep -nE 'schemas|constants' .vercelignore || echo "no schemas/constants exclusions"`
Expected: prints `no schemas/constants exclusions` (if it prints matching lines, remove those lines so the shared files ship with the Vercel build).

- [ ] **Step 2: Update `ops-runner/tsconfig.json` to include the shared files**

Replace the file with:

```json
{
  "compilerOptions": {
    "module": "CommonJS",
    "moduleResolution": "node",
    "target": "ES2022",
    "strict": true,
    "types": ["node", "jest"],
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "dist"
  },
  "include": [
    "src",
    "../schemas/seeding/**/*.ts",
    "../constants/ai_prompt_registry.ts"
  ]
}
```

(We drop `rootDir` so files outside `src` typecheck; `outDir` still applies for any build, but the worker runs via `tsx` in dev so emit layout is not relied upon.)

- [ ] **Step 3: Verify the worker still typechecks**

Run: `cd ops-runner && npm run typecheck`
Expected: PASS (no errors; the shared dirs are empty of `.ts` until Task 2/3, which is fine).

- [ ] **Step 4: Commit**

```bash
git add ops-runner/tsconfig.json .vercelignore
git commit -m "build(ops-runner): include shared schemas/constants in tsconfig"
```

---

### Task 2: Section Zod schemas under `schemas/seeding/`

**Files:**
- Create: `schemas/seeding/whyThisMatters.ts`
- Create: `schemas/seeding/topicsQuestions.ts`
- Create: `schemas/seeding/index.ts`

- [ ] **Step 1: Confirm `zod` is available to both projects**

Run: `node -e "require.resolve('zod'); console.log('zod ok')"`
Expected: prints `zod ok` (zod is already an app dependency; the worker resolves it from the repo root `node_modules`). If it fails, run `npm ls zod` at the repo root to confirm and stop.

- [ ] **Step 2: Create `schemas/seeding/whyThisMatters.ts`**

```ts
import { z } from "zod";

// Output of the nomination "why this matters" seeding section.
// One concise rationale plus optional supporting sources.
export const WhyThisMattersSchema = z.object({
  why_this_matters: z.string().min(1),
  sources: z
    .array(
      z.object({
        title: z.string().min(1),
        url: z.string().url(),
      }),
    )
    .default([]),
});

export type WhyThisMatters = z.infer<typeof WhyThisMattersSchema>;
```

- [ ] **Step 3: Create `schemas/seeding/topicsQuestions.ts`**

```ts
import { z } from "zod";

// Output of the topics/questions seeding section: a list of items, each a
// statement or a question, optionally with a short description.
export const TopicItemSchema = z.object({
  type: z.enum(["statement", "question"]),
  title: z.string().min(1),
  description: z.string().optional(),
});

export const TopicsQuestionsSchema = z.object({
  items: z.array(TopicItemSchema).min(1),
});

export type TopicItem = z.infer<typeof TopicItemSchema>;
export type TopicsQuestions = z.infer<typeof TopicsQuestionsSchema>;
```

- [ ] **Step 4: Create `schemas/seeding/index.ts`**

```ts
export * from "./whyThisMatters";
export * from "./topicsQuestions";
```

- [ ] **Step 5: Verify worker typecheck picks up the new files**

Run: `cd ops-runner && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add schemas/seeding
git commit -m "feat(seeding): add shared why-this-matters and topics/questions schemas"
```

---

### Task 3: Prompt registry in `constants/ai_prompt_registry.ts`

**Files:**
- Create: `constants/ai_prompt_registry.ts`
- Test: `ops-runner/src/__tests__/promptRegistry.test.ts`

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/promptRegistry.test.ts`:

```ts
import { promptRegistry } from "../../../constants/ai_prompt_registry";

describe("promptRegistry", () => {
  it("exposes the seeded keys with a schema and declared vars", () => {
    const why = promptRegistry["nomination.why_this_matters"];
    expect(why).toBeDefined();
    expect(why.declaredVars).toEqual(
      expect.arrayContaining(["podcast_name", "nominee_name"]),
    );
    // outputSchema must be a usable zod schema
    expect(why.outputSchema.safeParse({ why_this_matters: "x", sources: [] }).success).toBe(true);
  });

  it("topics key validates a well-formed items payload", () => {
    const topics = promptRegistry["nomination.topics_questions"];
    const ok = topics.outputSchema.safeParse({
      items: [{ type: "question", title: "Why now?" }],
    });
    expect(ok.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd ops-runner && npx jest promptRegistry -v`
Expected: FAIL (cannot find module `constants/ai_prompt_registry`).

- [ ] **Step 3: Create `constants/ai_prompt_registry.ts`**

```ts
import type { ZodType } from "zod";
// Relative import (not the @/ alias) so the file resolves identically under the
// Next bundler AND the worker's tsx runtime, which does not resolve tsconfig paths.
import { WhyThisMattersSchema, TopicsQuestionsSchema } from "../schemas/seeding";

export type PromptKey =
  | "nomination.why_this_matters"
  | "nomination.topics_questions";

export interface PromptRegistryEntry {
  outputSchema: ZodType;
  declaredVars: string[];
}

export const promptRegistry: Record<PromptKey, PromptRegistryEntry> = {
  "nomination.why_this_matters": {
    outputSchema: WhyThisMattersSchema,
    declaredVars: ["podcast_name", "nominee_name"],
  },
  "nomination.topics_questions": {
    outputSchema: TopicsQuestionsSchema,
    declaredVars: ["podcast_name", "nominee_name"],
  },
};

export function isPromptKey(key: string): key is PromptKey {
  return Object.prototype.hasOwnProperty.call(promptRegistry, key);
}
```

> **Note on imports:** shared files (`schemas/seeding/*`, `constants/ai_prompt_registry.ts`) use **relative** imports among themselves and import only `zod`. The app may still import them via its `@/` alias, but the files never depend on the alias. The worker never uses `@/`; all worker→shared imports go through a single re-export module created in the next step.

- [ ] **Step 4: Create a worker re-export module `ops-runner/src/shared.ts`**

This centralizes the one relative hop from the worker into the shared root files, so no worker file needs deep `../../../../` paths or the `@/` alias:

```ts
// Single bridge from worker code to the shared (zero-dep-but-zod) contract files.
export * from "../../constants/ai_prompt_registry";
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd ops-runner && npx jest promptRegistry -v`
Expected: PASS (both tests green).

- [ ] **Step 6: Typecheck**

Run: `cd ops-runner && npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add constants/ai_prompt_registry.ts ops-runner/src/shared.ts ops-runner/src/__tests__/promptRegistry.test.ts
git commit -m "feat(seeding): add prompt registry binding keys to schemas + vars"
```

- [ ] **Step 8: Open PR 1**

```bash
git push -u origin feature/ai-core-shared-schemas
gh pr create --base feature/seeding_service --title "AI Core PR1: shared seeding schemas + prompt registry" --body "Phase 1 / PR 1 of the AI Core. Adds shared Zod schemas under schemas/seeding and the prompt registry in constants/ai_prompt_registry.ts, plus worker tsconfig/jest wiring. See docs/superpowers/specs/2026-06-16-ai-core-seeding-design.md.

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

---

## PR 2 — Provider wrapper + middleware + SDK wiring

Branch: `feature/ai-core-providers` (off `feature/seeding_service` after PR 1 merges, or stacked on PR 1)

### File structure (PR 2)

- Modify: `ops-runner/src/services/llm/types.ts` — new request/result/middleware types
- Create: `ops-runner/src/services/llm/middleware.ts` — `withMiddleware`, `withTiming`, `withLogging`
- Create: `ops-runner/src/services/llm/providerRegistry.ts` — register/unregister/getLLM
- Create: `ops-runner/src/services/llm/providers/claude.ts`
- Create: `ops-runner/src/services/llm/providers/openai.ts`
- Create: `ops-runner/src/services/llm/providers/grok.ts`
- Modify: `ops-runner/src/services/llm/index.ts` — public surface
- Modify: `ops-runner/src/config.ts` — add `grokBaseUrl`
- Modify: `ops-runner/.env.example`
- Modify: `ops-runner/package.json` — add SDK deps
- Modify/replace: `ops-runner/src/__tests__/llm.test.ts`
- Create: `ops-runner/src/__tests__/middleware.test.ts`

---

### Task 4: Evolve the LLM types

**Files:**
- Modify: `ops-runner/src/services/llm/types.ts`

- [ ] **Step 1: Replace `types.ts`**

```ts
export type LLMProviderName = "claude" | "gpt" | "grok";

// Provider tools (e.g. web search) persisted on the ai_prompts row and passed
// through to the provider SDK. Shape stays loose so each provider maps it.
export type ToolConfig = Record<string, unknown> | unknown[];

export interface GenerateRequest {
  system?: string;
  user: string;
  model?: string;
  params?: Record<string, unknown>; // temperature, max_tokens, top_p, ...
  tools?: ToolConfig;
}

export interface LLMResult {
  text: string;
  usage: { tokens_in: number; tokens_out: number };
  raw: unknown;
}

export type GenerateFn = (req: GenerateRequest) => Promise<LLMResult>;

export interface LLMProvider {
  readonly name: LLMProviderName;
  generate: GenerateFn;
}

// Middleware wraps a GenerateFn with another GenerateFn.
export type Middleware = (next: GenerateFn) => GenerateFn;
```

- [ ] **Step 2: Typecheck (expect existing stubs to break — that's fine; next tasks fix them)**

Run: `cd ops-runner && npm run typecheck`
Expected: FAIL referencing `claude.ts`/`openai.ts`/`grok.ts`/`index.ts` still using the old `complete()` shape. Proceed to fix in Tasks 5–8. (Do not commit yet.)

---

### Task 5: Middleware composer + timing + logging

**Files:**
- Create: `ops-runner/src/services/llm/middleware.ts`
- Test: `ops-runner/src/__tests__/middleware.test.ts`

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/middleware.test.ts`:

```ts
import { withMiddleware, withTiming } from "../services/llm/middleware";
import type { GenerateFn, LLMResult, Middleware } from "../services/llm/types";

const baseResult: LLMResult = { text: "hi", usage: { tokens_in: 1, tokens_out: 1 }, raw: {} };

describe("withMiddleware", () => {
  it("applies middlewares left-to-right (outermost first)", async () => {
    const order: string[] = [];
    const base: GenerateFn = async () => {
      order.push("base");
      return baseResult;
    };
    const tag = (name: string): Middleware => (next) => async (req) => {
      order.push(`before:${name}`);
      const r = await next(req);
      order.push(`after:${name}`);
      return r;
    };
    const wrapped = withMiddleware(base, [tag("a"), tag("b")]);
    await wrapped({ user: "x" });
    expect(order).toEqual(["before:a", "before:b", "base", "after:b", "after:a"]);
  });

  it("withTiming records elapsed_ms on the result stats channel", async () => {
    const base: GenerateFn = async () => baseResult;
    const wrapped = withMiddleware(base, [withTiming]);
    const r = await wrapped({ user: "x" });
    expect(typeof (r as LLMResult & { elapsed_ms?: number }).elapsed_ms).toBe("number");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest middleware -v`
Expected: FAIL (cannot find `middleware`).

- [ ] **Step 3: Implement `middleware.ts`**

```ts
import { log } from "../../log";
import type { GenerateFn, Middleware } from "./types";

// Compose middlewares so the first in the array is the outermost wrapper.
export function withMiddleware(base: GenerateFn, middlewares: Middleware[]): GenerateFn {
  return middlewares.reduceRight((next, mw) => mw(next), base);
}

// Attaches elapsed_ms to the returned result (non-breaking extra field).
export const withTiming: Middleware = (next) => async (req) => {
  const start = process.hrtime.bigint();
  const result = await next(req);
  const elapsed_ms = Number(process.hrtime.bigint() - start) / 1e6;
  return Object.assign({}, result, { elapsed_ms });
};

export const withLogging: Middleware = (next) => async (req) => {
  try {
    const result = await next(req);
    log.info("llm.generate ok", {
      model: req.model ?? null,
      tokens_in: result.usage.tokens_in,
      tokens_out: result.usage.tokens_out,
    });
    return result;
  } catch (err) {
    log.error("llm.generate failed", {
      model: req.model ?? null,
      message: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
};
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd ops-runner && npx jest middleware -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/llm/types.ts ops-runner/src/services/llm/middleware.ts ops-runner/src/__tests__/middleware.test.ts
git commit -m "feat(ops-runner): add LLM generate types + middleware composer (timing, logging)"
```

---

### Task 6: Provider registry (add/remove/modify seam)

**Files:**
- Create: `ops-runner/src/services/llm/providerRegistry.ts`
- Test: extend `ops-runner/src/__tests__/llm.test.ts` (rewritten in Task 8)

- [ ] **Step 1: Implement `providerRegistry.ts`**

```ts
import { withMiddleware, withLogging, withTiming } from "./middleware";
import type { LLMProvider, LLMProviderName, Middleware } from "./types";

const providers = new Map<LLMProviderName, LLMProvider>();

// Default middleware chain applied to every provider's generate().
const defaultMiddleware: Middleware[] = [withTiming, withLogging];

export function registerProvider(provider: LLMProvider): void {
  providers.set(provider.name, provider);
}

export function unregisterProvider(name: LLMProviderName): void {
  providers.delete(name);
}

export function getLLM(name: LLMProviderName): LLMProvider {
  const provider = providers.get(name);
  if (!provider) {
    throw new Error(`LLM provider not available: ${name}`);
  }
  return {
    name: provider.name,
    generate: withMiddleware(provider.generate, defaultMiddleware),
  };
}
```

- [ ] **Step 2: Typecheck (still expects providers wired; continue)**

Run: `cd ops-runner && npm run typecheck`
Expected: FAIL only on the not-yet-updated `providers/*` and `index.ts`. Proceed.

---

### Task 7: Wire the three provider SDKs

**Files:**
- Modify: `ops-runner/package.json` (deps)
- Modify: `ops-runner/src/config.ts`
- Modify: `ops-runner/.env.example`
- Create: `ops-runner/src/services/llm/providers/claude.ts`
- Create: `ops-runner/src/services/llm/providers/openai.ts`
- Create: `ops-runner/src/services/llm/providers/grok.ts`

- [ ] **Step 1: Install SDK + zod deps in the worker**

Run:
```bash
cd ops-runner && npm install @anthropic-ai/sdk openai zod zod-to-json-schema
```
Expected: `package.json` dependencies updated; no errors.

- [ ] **Step 2: Add `grokBaseUrl` to config and env example**

Modify `ops-runner/src/config.ts` — add inside the `config` object:

```ts
  grokBaseUrl: process.env.GROK_BASE_URL ?? "https://api.x.ai/v1",
```

Append to `ops-runner/.env.example` under the LLM section:

```
GROK_BASE_URL=https://api.x.ai/v1
```

- [ ] **Step 3: Implement `providers/claude.ts`**

```ts
import Anthropic from "@anthropic-ai/sdk";
import { config } from "../../../config";
import type { GenerateRequest, LLMProvider, LLMResult } from "../types";

const DEFAULT_MODEL = "claude-opus-4-8";

function client(): Anthropic {
  if (!config.anthropicApiKey) throw new Error("ANTHROPIC_API_KEY not configured");
  return new Anthropic({ apiKey: config.anthropicApiKey });
}

export const claude: LLMProvider = {
  name: "claude",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const res = await client().messages.create({
      model: req.model ?? DEFAULT_MODEL,
      max_tokens: Number(req.params?.max_tokens ?? 4096),
      system: req.system,
      messages: [{ role: "user", content: req.user }],
      // Tools (e.g. web search) are passed through as configured on the prompt row.
      ...(req.tools ? { tools: req.tools as Anthropic.Tool[] } : {}),
      ...(req.params?.temperature !== undefined
        ? { temperature: Number(req.params.temperature) }
        : {}),
    });
    const text = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    return {
      text,
      usage: { tokens_in: res.usage.input_tokens, tokens_out: res.usage.output_tokens },
      raw: res,
    };
  },
};
```

- [ ] **Step 4: Implement `providers/openai.ts`**

```ts
import OpenAI from "openai";
import { config } from "../../../config";
import type { GenerateRequest, LLMProvider, LLMResult } from "../types";

const DEFAULT_MODEL = "gpt-5";

function client(): OpenAI {
  if (!config.openaiApiKey) throw new Error("OPENAI_API_KEY not configured");
  return new OpenAI({ apiKey: config.openaiApiKey });
}

export const openai: LLMProvider = {
  name: "gpt",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    messages.push({ role: "user", content: req.user });

    const res = await client().chat.completions.create({
      model: req.model ?? DEFAULT_MODEL,
      messages,
      ...(req.tools ? { tools: req.tools as OpenAI.Chat.ChatCompletionTool[] } : {}),
      ...(req.params?.temperature !== undefined
        ? { temperature: Number(req.params.temperature) }
        : {}),
    });
    return {
      text: res.choices[0]?.message?.content ?? "",
      usage: {
        tokens_in: res.usage?.prompt_tokens ?? 0,
        tokens_out: res.usage?.completion_tokens ?? 0,
      },
      raw: res,
    };
  },
};
```

- [ ] **Step 5: Implement `providers/grok.ts`**

```ts
import OpenAI from "openai";
import { config } from "../../../config";
import type { GenerateRequest, LLMProvider, LLMResult } from "../types";

const DEFAULT_MODEL = "grok-4";

function client(): OpenAI {
  if (!config.grokApiKey) throw new Error("GROK_API_KEY not configured");
  return new OpenAI({ apiKey: config.grokApiKey, baseURL: config.grokBaseUrl });
}

export const grok: LLMProvider = {
  name: "grok",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    messages.push({ role: "user", content: req.user });

    const res = await client().chat.completions.create({
      model: req.model ?? DEFAULT_MODEL,
      messages,
      ...(req.tools ? { tools: req.tools as OpenAI.Chat.ChatCompletionTool[] } : {}),
      ...(req.params?.temperature !== undefined
        ? { temperature: Number(req.params.temperature) }
        : {}),
    });
    return {
      text: res.choices[0]?.message?.content ?? "",
      usage: {
        tokens_in: res.usage?.prompt_tokens ?? 0,
        tokens_out: res.usage?.completion_tokens ?? 0,
      },
      raw: res,
    };
  },
};
```

> **On web search tools:** the exact tool spec per provider evolves with SDK versions. Each provider passes `req.tools` straight through; the persisted `ai_prompts.tools` JSON is authored to match the provider's current tool schema (Anthropic web_search tool, OpenAI/Grok tool entries). Adjust the cast/shape here if the installed SDK requires it — tests below mock the client and assert pass-through, so they stay valid.

- [ ] **Step 6: Typecheck**

Run: `cd ops-runner && npm run typecheck`
Expected: FAIL only on `index.ts` (next task). Providers themselves compile.

- [ ] **Step 7: Commit**

```bash
git add ops-runner/package.json ops-runner/package-lock.json ops-runner/src/config.ts ops-runner/.env.example ops-runner/src/services/llm/providers ops-runner/src/services/llm/providerRegistry.ts
git commit -m "feat(ops-runner): wire Claude/GPT/Grok provider SDKs behind a provider registry"
```

---

### Task 8: Public LLM surface + provider registration + tests

**Files:**
- Modify: `ops-runner/src/services/llm/index.ts`
- Replace: `ops-runner/src/__tests__/llm.test.ts`

- [ ] **Step 1: Replace `index.ts`**

```ts
import { registerProvider, unregisterProvider, getLLM } from "./providerRegistry";
import { config } from "../../config";
import { claude } from "./providers/claude";
import { openai } from "./providers/openai";
import { grok } from "./providers/grok";

// Register a provider only when its API key is present, so unavailable
// providers fail with a clear "not available" error rather than a runtime crash.
if (config.anthropicApiKey) registerProvider(claude);
if (config.openaiApiKey) registerProvider(openai);
if (config.grokApiKey) registerProvider(grok);

export { registerProvider, unregisterProvider, getLLM };
export { withMiddleware, withTiming, withLogging } from "./middleware";
export type {
  LLMProvider,
  LLMProviderName,
  GenerateRequest,
  GenerateFn,
  LLMResult,
  Middleware,
  ToolConfig,
} from "./types";
```

- [ ] **Step 2: Replace `ops-runner/src/__tests__/llm.test.ts`**

```ts
import { registerProvider, unregisterProvider, getLLM } from "../services/llm/providerRegistry";
import type { LLMProvider, LLMResult } from "../services/llm/types";

const fakeResult: LLMResult = { text: "ok", usage: { tokens_in: 2, tokens_out: 3 }, raw: {} };

function fakeProvider(name: LLMProvider["name"]): LLMProvider {
  return { name, generate: async () => fakeResult };
}

describe("provider registry", () => {
  afterEach(() => {
    (["claude", "gpt", "grok"] as const).forEach(unregisterProvider);
  });

  it("registers and returns a middleware-wrapped provider", async () => {
    registerProvider(fakeProvider("claude"));
    const llm = getLLM("claude");
    expect(llm.name).toBe("claude");
    const r = (await llm.generate({ user: "hi" })) as LLMResult & { elapsed_ms?: number };
    expect(r.text).toBe("ok");
    expect(typeof r.elapsed_ms).toBe("number"); // timing middleware applied
  });

  it("throws a clear error for an unregistered provider", () => {
    expect(() => getLLM("grok")).toThrow("LLM provider not available: grok");
  });

  it("unregister removes a provider", () => {
    registerProvider(fakeProvider("gpt"));
    unregisterProvider("gpt");
    expect(() => getLLM("gpt")).toThrow("LLM provider not available: gpt");
  });
});
```

- [ ] **Step 3: Run the LLM tests**

Run: `cd ops-runner && npx jest llm middleware -v`
Expected: PASS.

- [ ] **Step 4: Full typecheck + test suite**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 5: Commit + open PR 2**

```bash
git add ops-runner/src/services/llm/index.ts ops-runner/src/__tests__/llm.test.ts
git commit -m "feat(ops-runner): register providers by key + provider registry tests"
git push -u origin feature/ai-core-providers
gh pr create --base feature/seeding_service --title "AI Core PR2: provider wrapper + middleware + SDKs" --body "Phase 1 / PR 2. Evolves the LLM interface to generate(), adds a middleware seam (timing/logging) and a pluggable provider registry, and wires Claude/GPT/Grok SDKs.

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

---

## PR 3 — Prompt service (assembly + management) + PATCH endpoint

Branch: `feature/ai-core-prompts`

### File structure (PR 3)

- Create: `ops-runner/src/services/prompts/types.ts` — `AiPromptRow`, `RenderedPrompt`, errors
- Create: `ops-runner/src/services/prompts/index.ts` — getActivePrompt/assemblePrompt/updatePrompt/createPromptVersion
- Create: `ops-runner/src/http/routes/prompts.ts` — `PATCH /ai/prompts/:key`
- Modify: `ops-runner/src/http/server.ts` — mount prompt routes
- Test: `ops-runner/src/__tests__/prompts.test.ts`

---

### Task 9: Prompt assembly (`getActivePrompt`, `assemblePrompt`)

**Files:**
- Create: `ops-runner/src/services/prompts/types.ts`
- Create: `ops-runner/src/services/prompts/index.ts`
- Test: `ops-runner/src/__tests__/prompts.test.ts`

- [ ] **Step 1: Create `ops-runner/src/services/prompts/types.ts`**

```ts
import type { ToolConfig } from "../llm/types";

export interface AiPromptRow {
  id: string;
  key: string;
  version: number;
  is_active: boolean;
  system_prompt: string | null;
  user_prompt: string | null;
  provider: string;
  model: string | null;
  tools: ToolConfig;
  model_params: Record<string, unknown>;
  description: string | null;
}

export interface RenderedPrompt {
  system?: string;
  user: string;
  provider: string;
  model?: string;
  params: Record<string, unknown>;
  tools?: ToolConfig;
}

export class PromptNotFoundError extends Error {}
export class PromptVarError extends Error {}
export class UnknownPromptKeyError extends Error {}
```

- [ ] **Step 2: Write the failing test (assembly happy-path + errors)**

Create `ops-runner/src/__tests__/prompts.test.ts`:

```ts
import { assemblePrompt, interpolate } from "../services/prompts";
import { PromptVarError, UnknownPromptKeyError } from "../services/prompts/types";

jest.mock("../services/prompts/db", () => ({
  fetchActivePromptRow: jest.fn(),
}));
import { fetchActivePromptRow } from "../services/prompts/db";

const row = {
  id: "1",
  key: "nomination.why_this_matters",
  version: 1,
  is_active: true,
  system_prompt: "You write for {{podcast_name}}.",
  user_prompt: "Explain why {{nominee_name}} matters for {{podcast_name}}.",
  provider: "claude",
  model: "claude-opus-4-8",
  tools: [],
  model_params: { temperature: 0.4 },
  description: null,
};

describe("interpolate", () => {
  it("replaces {{vars}} and leaves nothing behind", () => {
    expect(interpolate("hi {{a}} {{b}}", { a: "x", b: "y" })).toBe("hi x y");
  });
});

describe("assemblePrompt", () => {
  beforeEach(() => {
    (fetchActivePromptRow as jest.Mock).mockReset();
  });

  it("renders system + user with vars and passes provider/model/tools/params", async () => {
    (fetchActivePromptRow as jest.Mock).mockResolvedValue(row);
    const rendered = await assemblePrompt("nomination.why_this_matters", {
      podcast_name: "Acme",
      nominee_name: "Ada",
    });
    expect(rendered.system).toBe("You write for Acme.");
    expect(rendered.user).toBe("Explain why Ada matters for Acme.");
    expect(rendered.provider).toBe("claude");
    expect(rendered.model).toBe("claude-opus-4-8");
    expect(rendered.params).toEqual({ temperature: 0.4 });
  });

  it("throws PromptVarError when a declared var is missing", async () => {
    (fetchActivePromptRow as jest.Mock).mockResolvedValue(row);
    await expect(
      assemblePrompt("nomination.why_this_matters", { podcast_name: "Acme" }),
    ).rejects.toBeInstanceOf(PromptVarError);
  });

  it("throws UnknownPromptKeyError for a key not in the registry", async () => {
    await expect(
      // @ts-expect-error testing invalid key
      assemblePrompt("nope.key", {}),
    ).rejects.toBeInstanceOf(UnknownPromptKeyError);
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `cd ops-runner && npx jest prompts -v`
Expected: FAIL (modules `prompts` / `prompts/db` not found).

- [ ] **Step 4: Create the DB access shim `ops-runner/src/services/prompts/db.ts`**

```ts
import { getSupabase } from "../supabase";
import type { AiPromptRow } from "./types";

export async function fetchActivePromptRow(key: string): Promise<AiPromptRow | null> {
  const { data, error } = await getSupabase()
    .from("ai_prompts")
    .select("*")
    .eq("key", key)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(`ai_prompts fetch failed: ${error.message}`);
  return (data as AiPromptRow) ?? null;
}
```

- [ ] **Step 5: Create `ops-runner/src/services/prompts/index.ts` (assembly portion)**

```ts
import { promptRegistry, isPromptKey, type PromptKey } from "../../shared";
import { fetchActivePromptRow } from "./db";
import {
  PromptNotFoundError,
  PromptVarError,
  UnknownPromptKeyError,
  type AiPromptRow,
  type RenderedPrompt,
} from "./types";

export function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, name: string) => {
    if (!(name in vars)) throw new PromptVarError(`Missing template variable: ${name}`);
    return vars[name];
  });
}

export async function getActivePrompt(key: PromptKey): Promise<AiPromptRow> {
  const row = await fetchActivePromptRow(key);
  if (!row) throw new PromptNotFoundError(`No active ai_prompts row for key: ${key}`);
  return row;
}

export async function assemblePrompt(
  key: PromptKey,
  vars: Record<string, string>,
): Promise<RenderedPrompt> {
  if (!isPromptKey(key)) throw new UnknownPromptKeyError(`Unknown prompt key: ${key}`);
  for (const required of promptRegistry[key].declaredVars) {
    if (!(required in vars)) {
      throw new PromptVarError(`Missing declared variable "${required}" for ${key}`);
    }
  }
  const row = await getActivePrompt(key);
  return {
    system: row.system_prompt ? interpolate(row.system_prompt, vars) : undefined,
    user: interpolate(row.user_prompt ?? "", vars),
    provider: row.provider,
    model: row.model ?? undefined,
    params: row.model_params ?? {},
    tools: row.tools,
  };
}

export {
  PromptNotFoundError,
  PromptVarError,
  UnknownPromptKeyError,
} from "./types";
```

- [ ] **Step 6: Run to verify it passes**

Run: `cd ops-runner && npx jest prompts -v`
Expected: PASS (interpolate + assemble cases green).

- [ ] **Step 7: Commit**

```bash
git add ops-runner/src/services/prompts ops-runner/src/__tests__/prompts.test.ts
git commit -m "feat(ops-runner): prompt assembly (getActivePrompt, assemblePrompt, interpolate)"
```

---

### Task 10: Prompt management (`updatePrompt`, `createPromptVersion`)

**Files:**
- Modify: `ops-runner/src/services/prompts/db.ts`
- Modify: `ops-runner/src/services/prompts/index.ts`
- Modify: `ops-runner/src/__tests__/prompts.test.ts`

- [ ] **Step 1: Add the failing tests**

Append to `ops-runner/src/__tests__/prompts.test.ts`:

```ts
import { updatePrompt, createPromptVersion } from "../services/prompts";

jest.mock("../services/prompts/db", () => ({
  fetchActivePromptRow: jest.fn(),
  updateActivePromptRow: jest.fn(),
  insertNextPromptVersion: jest.fn(),
}));
import { updateActivePromptRow, insertNextPromptVersion } from "../services/prompts/db";

describe("updatePrompt", () => {
  it("patches only allowlisted editable fields on the active row", async () => {
    (updateActivePromptRow as jest.Mock).mockResolvedValue({ ...row, user_prompt: "new" });
    await updatePrompt("nomination.why_this_matters", {
      user_prompt: "new",
      // @ts-expect-error not editable, must be dropped
      version: 99,
    });
    const patch = (updateActivePromptRow as jest.Mock).mock.calls[0][1];
    expect(patch).toHaveProperty("user_prompt", "new");
    expect(patch).not.toHaveProperty("version");
  });
});

describe("createPromptVersion", () => {
  it("delegates to insertNextPromptVersion and returns the new row", async () => {
    (insertNextPromptVersion as jest.Mock).mockResolvedValue({ ...row, version: 2 });
    const created = await createPromptVersion("nomination.why_this_matters", { user_prompt: "v2" });
    expect(created.version).toBe(2);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest prompts -v`
Expected: FAIL (`updatePrompt`/`createPromptVersion`/new db fns missing).

- [ ] **Step 3: Add db functions to `ops-runner/src/services/prompts/db.ts`**

Append:

```ts
const EDITABLE_FIELDS = [
  "system_prompt",
  "user_prompt",
  "provider",
  "model",
  "model_params",
  "tools",
  "description",
] as const;

export type EditablePromptPatch = Partial<
  Pick<AiPromptRow, (typeof EDITABLE_FIELDS)[number]>
>;

export function pickEditable(patch: Record<string, unknown>): EditablePromptPatch {
  const out: Record<string, unknown> = {};
  for (const f of EDITABLE_FIELDS) if (f in patch) out[f] = patch[f];
  return out as EditablePromptPatch;
}

export async function updateActivePromptRow(
  key: string,
  patch: EditablePromptPatch,
): Promise<AiPromptRow> {
  const { data, error } = await getSupabase()
    .from("ai_prompts")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("key", key)
    .eq("is_active", true)
    .select("*")
    .single();
  if (error) throw new Error(`ai_prompts update failed: ${error.message}`);
  return data as AiPromptRow;
}

// Insert a new version for the key and flip is_active to the new row.
export async function insertNextPromptVersion(
  key: string,
  fields: EditablePromptPatch,
): Promise<AiPromptRow> {
  const supabase = getSupabase();
  const { data: latest, error: maxErr } = await supabase
    .from("ai_prompts")
    .select("version")
    .eq("key", key)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (maxErr) throw new Error(`ai_prompts version lookup failed: ${maxErr.message}`);
  const nextVersion = (latest?.version ?? 0) + 1;

  // Deactivate the current active row, then insert the new active version.
  const { error: deErr } = await supabase
    .from("ai_prompts")
    .update({ is_active: false })
    .eq("key", key)
    .eq("is_active", true);
  if (deErr) throw new Error(`ai_prompts deactivate failed: ${deErr.message}`);

  const { data, error } = await supabase
    .from("ai_prompts")
    .insert({ key, version: nextVersion, is_active: true, ...fields })
    .select("*")
    .single();
  if (error) throw new Error(`ai_prompts insert failed: ${error.message}`);
  return data as AiPromptRow;
}
```

- [ ] **Step 4: Add `updatePrompt`/`createPromptVersion` to `ops-runner/src/services/prompts/index.ts`**

Append (and update the db import at the top to include the new fns):

```ts
import {
  fetchActivePromptRow,
  updateActivePromptRow,
  insertNextPromptVersion,
  pickEditable,
  type EditablePromptPatch,
} from "./db";

export async function updatePrompt(
  key: PromptKey,
  patch: Record<string, unknown>,
): Promise<AiPromptRow> {
  if (!isPromptKey(key)) throw new UnknownPromptKeyError(`Unknown prompt key: ${key}`);
  return updateActivePromptRow(key, pickEditable(patch));
}

export async function createPromptVersion(
  key: PromptKey,
  fields: EditablePromptPatch,
): Promise<AiPromptRow> {
  if (!isPromptKey(key)) throw new UnknownPromptKeyError(`Unknown prompt key: ${key}`);
  return insertNextPromptVersion(key, pickEditable(fields as Record<string, unknown>));
}
```

> Replace the existing `import { fetchActivePromptRow } from "./db";` line from Task 9 with the combined import above so there is a single db import.

- [ ] **Step 5: Run to verify it passes**

Run: `cd ops-runner && npx jest prompts -v`
Expected: PASS (all prompt tests).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/services/prompts
git commit -m "feat(ops-runner): updatePrompt (in-place) + createPromptVersion (internal)"
```

---

### Task 11: `PATCH /ai/prompts/:key` route

**Files:**
- Create: `ops-runner/src/http/routes/prompts.ts`
- Modify: `ops-runner/src/http/server.ts`
- Modify: `ops-runner/src/__tests__/prompts.test.ts` (route test) — or new `prompts.route.test.ts`

- [ ] **Step 1: Write the failing route test**

Create `ops-runner/src/__tests__/prompts.route.test.ts`:

```ts
import request from "supertest";
import express from "express";
import promptRoutes from "../http/routes/prompts";

jest.mock("../services/prompts", () => ({
  updatePrompt: jest.fn(),
}));
import { updatePrompt } from "../services/prompts";

function app() {
  const a = express();
  a.use(express.json());
  a.use(promptRoutes);
  return a;
}

describe("PATCH /ai/prompts/:key", () => {
  beforeEach(() => (updatePrompt as jest.Mock).mockReset());

  it("updates a known key and returns the row", async () => {
    (updatePrompt as jest.Mock).mockResolvedValue({ key: "nomination.why_this_matters", user_prompt: "x" });
    const res = await request(app())
      .patch("/ai/prompts/nomination.why_this_matters")
      .send({ user_prompt: "x" });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user_prompt).toBe("x");
  });

  it("returns 400 for an unknown key", async () => {
    const { UnknownPromptKeyError } = jest.requireActual("../services/prompts/types");
    (updatePrompt as jest.Mock).mockRejectedValue(new UnknownPromptKeyError("nope"));
    const res = await request(app()).patch("/ai/prompts/nope").send({ user_prompt: "x" });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
```

- [ ] **Step 2: Install supertest (dev dep)**

Run: `cd ops-runner && npm install -D supertest @types/supertest`
Expected: dev deps added.

- [ ] **Step 3: Run to verify it fails**

Run: `cd ops-runner && npx jest prompts.route -v`
Expected: FAIL (route module missing).

- [ ] **Step 4: Implement `ops-runner/src/http/routes/prompts.ts`**

```ts
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { updatePrompt } from "../../services/prompts";
import { UnknownPromptKeyError } from "../../services/prompts/types";

const router = Router();

router.patch("/ai/prompts/:key", async (req, res) => {
  try {
    const row = await updatePrompt(req.params.key as never, req.body ?? {});
    res.status(200).json(successResponse(row));
  } catch (err) {
    if (err instanceof UnknownPromptKeyError) {
      res.status(400).json(errorResponse(err.message));
      return;
    }
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

export default router;
```

- [ ] **Step 5: Mount it in `ops-runner/src/http/server.ts`**

Add the import and mount after `jobRoutes`:

```ts
import promptRoutes from "./routes/prompts";
// ...
  app.use(jobRoutes);
  app.use(promptRoutes);
```

- [ ] **Step 6: Run to verify it passes + full suite**

Run: `cd ops-runner && npx jest prompts.route -v && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 7: Commit + open PR 3**

```bash
git add ops-runner/src/http/routes/prompts.ts ops-runner/src/http/server.ts ops-runner/src/__tests__/prompts.route.test.ts ops-runner/package.json ops-runner/package-lock.json
git commit -m "feat(ops-runner): PATCH /ai/prompts/:key persists in-place prompt edits"
git push -u origin feature/ai-core-prompts
gh pr create --base feature/seeding_service --title "AI Core PR3: prompt service + PATCH endpoint" --body "Phase 1 / PR 3. Prompt assembly + management (updatePrompt in-place, createPromptVersion internal) over ai_prompts, plus PATCH /ai/prompts/:key for the modal.

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

---

## PR 4 — Generation pipeline: background_jobs + structured output + queue + endpoints + docs

Branch: `feature/ai-core-generation`

### File structure (PR 4)

- Create: `supabase/migrations/<ts>_create_background_jobs.sql`
- Create: `supabase/migrations/<ts>_seed_ai_prompts.sql`
- Create: `ops-runner/src/services/jobs/dedupe.ts`
- Create: `ops-runner/src/services/jobs/backgroundJobs.ts`
- Create: `ops-runner/src/services/structured/index.ts`
- Create: `ops-runner/src/queue/handlers/aiGenerate.ts`
- Modify: `ops-runner/src/queue/registry.ts` (register `ai-generate`)
- Create: `ops-runner/src/http/routes/ai.ts`
- Modify: `ops-runner/src/http/server.ts` (mount ai routes)
- Modify: `ops-runner/README.md`, root `CLAUDE.md`
- Tests: `dedupe.test.ts`, `structured.test.ts`, `aiGenerate.handler.test.ts`, `ai.route.test.ts`

---

### Task 12: Migrations — `background_jobs` + seed prompts

**Files:**
- Create: `supabase/migrations/20260616130000_create_background_jobs.sql`
- Create: `supabase/migrations/20260616140000_seed_ai_prompts.sql`

- [ ] **Step 1: Create `supabase/migrations/20260616130000_create_background_jobs.sql`**

```sql
CREATE TABLE IF NOT EXISTS public.background_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  status text NOT NULL DEFAULT 'queued',  -- queued | running | succeeded | failed
  dedupe_key text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  error text,
  stats jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  started_at timestamptz,
  finished_at timestamptz
);

-- At most one ACTIVE job per (type, dedupe_key) — durable request dedup.
CREATE UNIQUE INDEX IF NOT EXISTS idx_background_jobs_active_dedupe
  ON public.background_jobs (type, dedupe_key)
  WHERE status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_background_jobs_type_status
  ON public.background_jobs (type, status);
CREATE INDEX IF NOT EXISTS idx_background_jobs_created_at
  ON public.background_jobs (created_at DESC);

REVOKE ALL ON public.background_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.background_jobs TO service_role;
```

- [ ] **Step 2: Create `supabase/migrations/20260616140000_seed_ai_prompts.sql`**

```sql
-- Seed two representative prompts so the AI Core pipeline is exercisable end-to-end.
-- Full prompt migration happens as each section is wired (phases 3-4).
INSERT INTO public.ai_prompts
  (key, version, is_active, system_prompt, user_prompt, provider, model, tools, model_params, description)
VALUES
  (
    'nomination.why_this_matters', 1, true,
    'You are an editorial assistant for the podcast "{{podcast_name}}". Write tight, factual copy. Respond ONLY with the requested JSON.',
    'In 2-4 sentences, explain why having {{nominee_name}} on {{podcast_name}} matters. Include 0-3 supporting sources (title + url) if you find strong ones.',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.4, "max_tokens": 1024}'::jsonb,
    'Nomination: why this guest matters'
  ),
  (
    'nomination.topics_questions', 1, true,
    'You generate discussion topics and questions for the podcast "{{podcast_name}}". Respond ONLY with the requested JSON.',
    'Produce a mix of statements and questions to explore with {{nominee_name}} on {{podcast_name}}.',
    'claude', 'claude-opus-4-8', '[]'::jsonb,
    '{"temperature": 0.6, "max_tokens": 2048}'::jsonb,
    'Nomination: topics and questions'
  )
ON CONFLICT (key, version) DO NOTHING;
```

- [ ] **Step 3: Validate migration ordering**

Run: `npm run migrations:check-order`
Expected: PASS. If it FAILS (another migration merged ahead), rename both files to timestamps later than the new head (keeping the `background_jobs` file before the seed file) and re-run until it passes.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20260616130000_create_background_jobs.sql supabase/migrations/20260616140000_seed_ai_prompts.sql
git commit -m "feat(seeding): add background_jobs table + seed two ai_prompts"
```

---

### Task 13: Dedup hashing + background_jobs CRUD

**Files:**
- Create: `ops-runner/src/services/jobs/dedupe.ts`
- Create: `ops-runner/src/services/jobs/backgroundJobs.ts`
- Test: `ops-runner/src/__tests__/dedupe.test.ts`

- [ ] **Step 1: Write the failing dedupe test**

Create `ops-runner/src/__tests__/dedupe.test.ts`:

```ts
import { dedupeKeyFor } from "../services/jobs/dedupe";

describe("dedupeKeyFor", () => {
  it("is stable regardless of variable key order", () => {
    const a = dedupeKeyFor("nomination.why_this_matters", { x: "1", y: "2" });
    const b = dedupeKeyFor("nomination.why_this_matters", { y: "2", x: "1" });
    expect(a).toBe(b);
  });

  it("differs when payload differs", () => {
    const a = dedupeKeyFor("nomination.why_this_matters", { x: "1" });
    const b = dedupeKeyFor("nomination.why_this_matters", { x: "2" });
    expect(a).not.toBe(b);
  });

  it("includes providerOverride in the hash", () => {
    const a = dedupeKeyFor("k", { x: "1" });
    const b = dedupeKeyFor("k", { x: "1" }, "grok");
    expect(a).not.toBe(b);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest dedupe -v`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `ops-runner/src/services/jobs/dedupe.ts`**

```ts
import { createHash } from "crypto";

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(",")}}`;
}

export function dedupeKeyFor(
  promptKey: string,
  variables: Record<string, unknown>,
  providerOverride?: string,
): string {
  const basis = canonical({ promptKey, variables, providerOverride: providerOverride ?? "" });
  return createHash("sha256").update(basis).digest("hex");
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd ops-runner && npx jest dedupe -v`
Expected: PASS.

- [ ] **Step 5: Implement `ops-runner/src/services/jobs/backgroundJobs.ts`**

```ts
import { getSupabase } from "../supabase";

export type JobStatus = "queued" | "running" | "succeeded" | "failed";

export interface BackgroundJob {
  id: string;
  type: string;
  status: JobStatus;
  dedupe_key: string;
  payload: Record<string, unknown>;
  result: unknown | null;
  error: string | null;
  stats: unknown | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

// Returns an existing ACTIVE job for (type, dedupe_key), or null.
export async function findActiveJob(type: string, dedupeKey: string): Promise<BackgroundJob | null> {
  const { data, error } = await getSupabase()
    .from("background_jobs")
    .select("*")
    .eq("type", type)
    .eq("dedupe_key", dedupeKey)
    .in("status", ["queued", "running"])
    .maybeSingle();
  if (error) throw new Error(`background_jobs lookup failed: ${error.message}`);
  return (data as BackgroundJob) ?? null;
}

// Inserts a queued job. On unique-violation (race), returns the existing active job.
export async function enqueueJob(
  type: string,
  dedupeKey: string,
  payload: Record<string, unknown>,
): Promise<{ job: BackgroundJob; deduped: boolean }> {
  const existing = await findActiveJob(type, dedupeKey);
  if (existing) return { job: existing, deduped: true };

  const { data, error } = await getSupabase()
    .from("background_jobs")
    .insert({ type, dedupe_key: dedupeKey, status: "queued", payload })
    .select("*")
    .single();
  if (error) {
    // 23505 = unique_violation: a concurrent insert won the race.
    if ((error as { code?: string }).code === "23505") {
      const raced = await findActiveJob(type, dedupeKey);
      if (raced) return { job: raced, deduped: true };
    }
    throw new Error(`background_jobs insert failed: ${error.message}`);
  }
  return { job: data as BackgroundJob, deduped: false };
}

export async function markRunning(id: string): Promise<void> {
  const { error } = await getSupabase()
    .from("background_jobs")
    .update({ status: "running", started_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`background_jobs markRunning failed: ${error.message}`);
}

export async function markSucceeded(id: string, result: unknown, stats: unknown): Promise<void> {
  const { error } = await getSupabase()
    .from("background_jobs")
    .update({ status: "succeeded", result, stats, finished_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`background_jobs markSucceeded failed: ${error.message}`);
}

export async function markFailed(id: string, message: string, result?: unknown): Promise<void> {
  const { error } = await getSupabase()
    .from("background_jobs")
    .update({ status: "failed", error: message, result: result ?? null, finished_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`background_jobs markFailed failed: ${error.message}`);
}

export async function getJob(id: string): Promise<BackgroundJob | null> {
  const { data, error } = await getSupabase()
    .from("background_jobs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`background_jobs get failed: ${error.message}`);
  return (data as BackgroundJob) ?? null;
}
```

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/services/jobs ops-runner/src/__tests__/dedupe.test.ts
git commit -m "feat(ops-runner): dedupe hashing + background_jobs CRUD helpers"
```

---

### Task 14: Structured-output helper

**Files:**
- Create: `ops-runner/src/services/structured/index.ts`
- Test: `ops-runner/src/__tests__/structured.test.ts`

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/structured.test.ts`:

```ts
import { z } from "zod";
import { generateStructured, StructuredOutputError } from "../services/structured";

jest.mock("../services/prompts", () => ({ assemblePrompt: jest.fn() }));
jest.mock("../services/llm", () => ({ getLLM: jest.fn() }));
import { assemblePrompt } from "../services/prompts";
import { getLLM } from "../services/llm";

const schema = z.object({ answer: z.string() });

function rendered() {
  return { user: "q", provider: "claude", params: {}, tools: undefined, model: "m" };
}
function provider(texts: string[]) {
  let i = 0;
  return {
    name: "claude" as const,
    generate: jest.fn(async () => ({
      text: texts[Math.min(i++, texts.length - 1)],
      usage: { tokens_in: 1, tokens_out: 1 },
      raw: {},
    })),
  };
}

describe("generateStructured", () => {
  beforeEach(() => {
    (assemblePrompt as jest.Mock).mockResolvedValue(rendered());
  });

  it("returns parsed data on first valid response", async () => {
    (getLLM as jest.Mock).mockReturnValue(provider(['{"answer":"yes"}']));
    const out = await generateStructured({ schema, promptKey: "k" as never, variables: {} });
    expect(out.data).toEqual({ answer: "yes" });
    expect(out.stats.attempts).toBe(1);
  });

  it("retries then succeeds (counts attempts)", async () => {
    const p = provider(["not json", '{"answer":"ok"}']);
    (getLLM as jest.Mock).mockReturnValue(p);
    const out = await generateStructured({ schema, promptKey: "k" as never, variables: {} });
    expect(out.data).toEqual({ answer: "ok" });
    expect(out.stats.attempts).toBe(2);
  });

  it("throws StructuredOutputError after 2 failed retries (3 calls total)", async () => {
    const p = provider(["bad", "still bad", "nope", "extra"]);
    (getLLM as jest.Mock).mockReturnValue(p);
    await expect(
      generateStructured({ schema, promptKey: "k" as never, variables: {} }),
    ).rejects.toBeInstanceOf(StructuredOutputError);
    expect(p.generate).toHaveBeenCalledTimes(3); // initial + 2 retries
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest structured -v`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `ops-runner/src/services/structured/index.ts`**

```ts
import { zodToJsonSchema } from "zod-to-json-schema";
import type { ZodType } from "zod";
import { assemblePrompt } from "../prompts";
import type { PromptKey } from "../../shared";
import { getLLM } from "../llm";
import type { LLMProviderName, LLMResult } from "../llm/types";

const MAX_RETRIES = 2;

export class StructuredOutputError extends Error {
  constructor(message: string, public readonly rawOutput: string) {
    super(message);
  }
}

export interface GenerateStructuredArgs<T> {
  schema: ZodType<T>;
  promptKey: PromptKey;
  variables: Record<string, string>;
  providerOverride?: LLMProviderName;
}

export interface GenerateStructuredResult<T> {
  data: T;
  renderedPrompt: { system?: string; user: string };
  stats: {
    provider: string;
    model?: string;
    tokens_in: number;
    tokens_out: number;
    elapsed_ms?: number;
    attempts: number;
  };
}

// Pull the first balanced JSON object/array out of a text blob.
function extractJson(text: string): string | null {
  const start = text.search(/[[{]/);
  if (start === -1) return null;
  const open = text[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

export async function generateStructured<T>(
  args: GenerateStructuredArgs<T>,
): Promise<GenerateStructuredResult<T>> {
  const { schema, promptKey, variables, providerOverride } = args;
  const rendered = await assemblePrompt(promptKey, variables);
  const providerName = (providerOverride ?? rendered.provider) as LLMProviderName;
  const llm = getLLM(providerName);

  const jsonShape = JSON.stringify(zodToJsonSchema(schema));
  const baseUser =
    `${rendered.user}\n\nRespond with ONLY a JSON value matching this JSON Schema ` +
    `(no prose, no code fences):\n${jsonShape}`;

  let user = baseUser;
  let lastRaw = "";
  let lastErr = "";

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    const result: LLMResult & { elapsed_ms?: number } = await llm.generate({
      system: rendered.system,
      user,
      model: rendered.model,
      params: rendered.params,
      tools: rendered.tools,
    });
    lastRaw = result.text;
    const json = extractJson(result.text);
    if (json) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch (e) {
        lastErr = `JSON parse error: ${e instanceof Error ? e.message : String(e)}`;
        user = `${baseUser}\n\nYour previous reply was not valid JSON: ${lastErr}. Try again.`;
        continue;
      }
      const check = schema.safeParse(parsed);
      if (check.success) {
        return {
          data: check.data,
          renderedPrompt: { system: rendered.system, user: rendered.user },
          stats: {
            provider: providerName,
            model: rendered.model,
            tokens_in: result.usage.tokens_in,
            tokens_out: result.usage.tokens_out,
            elapsed_ms: result.elapsed_ms,
            attempts: attempt,
          },
        };
      }
      lastErr = check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } else {
      lastErr = "No JSON found in the response.";
    }
    user = `${baseUser}\n\nYour previous reply failed validation: ${lastErr}. Return corrected JSON.`;
  }

  throw new StructuredOutputError(
    `Structured output failed after ${MAX_RETRIES + 1} attempts: ${lastErr}`,
    lastRaw,
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd ops-runner && npx jest structured -v`
Expected: PASS (all three cases).

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/structured ops-runner/src/__tests__/structured.test.ts
git commit -m "feat(ops-runner): structured-output helper (zod validate + <=2 retries)"
```

---

### Task 15: `ai-generate` queue handler + registration

**Files:**
- Create: `ops-runner/src/queue/handlers/aiGenerate.ts`
- Modify: `ops-runner/src/queue/registry.ts`
- Test: `ops-runner/src/__tests__/aiGenerate.handler.test.ts`

- [ ] **Step 1: Write the failing handler test**

Create `ops-runner/src/__tests__/aiGenerate.handler.test.ts`:

```ts
import { runAiGenerateJob } from "../queue/handlers/aiGenerate";

jest.mock("../services/jobs/backgroundJobs", () => ({
  markRunning: jest.fn(),
  markSucceeded: jest.fn(),
  markFailed: jest.fn(),
}));
jest.mock("../services/structured", () => ({
  generateStructured: jest.fn(),
  StructuredOutputError: class extends Error {},
}));
import { markRunning, markSucceeded, markFailed } from "../services/jobs/backgroundJobs";
import { generateStructured } from "../services/structured";

const payload = { jobId: "j1", promptKey: "nomination.why_this_matters", variables: { podcast_name: "A", nominee_name: "B" } };

describe("runAiGenerateJob", () => {
  beforeEach(() => jest.clearAllMocks());

  it("marks running then succeeded with result+stats", async () => {
    (generateStructured as jest.Mock).mockResolvedValue({
      data: { why_this_matters: "x", sources: [] },
      stats: { provider: "claude", attempts: 1, tokens_in: 1, tokens_out: 1 },
    });
    await runAiGenerateJob(payload);
    expect(markRunning).toHaveBeenCalledWith("j1");
    expect(markSucceeded).toHaveBeenCalledWith("j1", { why_this_matters: "x", sources: [] }, expect.any(Object));
    expect(markFailed).not.toHaveBeenCalled();
  });

  it("marks failed when generation throws", async () => {
    (generateStructured as jest.Mock).mockRejectedValue(new Error("boom"));
    await runAiGenerateJob(payload);
    expect(markFailed).toHaveBeenCalledWith("j1", "boom", undefined);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest aiGenerate.handler -v`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `ops-runner/src/queue/handlers/aiGenerate.ts`**

```ts
import { promptRegistry, type PromptKey } from "../../shared";
import { generateStructured, StructuredOutputError } from "../../services/structured";
import { markRunning, markSucceeded, markFailed } from "../../services/jobs/backgroundJobs";
import type { LLMProviderName } from "../../services/llm/types";

export interface AiGeneratePayload {
  jobId: string;
  promptKey: PromptKey;
  variables: Record<string, string>;
  providerOverride?: LLMProviderName;
}

export async function runAiGenerateJob(payload: AiGeneratePayload): Promise<void> {
  const { jobId, promptKey, variables, providerOverride } = payload;
  try {
    await markRunning(jobId);
    const { outputSchema } = promptRegistry[promptKey];
    const out = await generateStructured({
      schema: outputSchema,
      promptKey,
      variables,
      providerOverride,
    });
    await markSucceeded(jobId, out.data, out.stats);
  } catch (err) {
    const raw = err instanceof StructuredOutputError ? err.rawOutput : undefined;
    await markFailed(jobId, err instanceof Error ? err.message : String(err), raw);
  }
}
```

- [ ] **Step 4: Register the queue + job type in `ops-runner/src/queue/registry.ts`**

Append below the existing registry exports:

```ts
import { InMemoryQueue } from "./InMemoryQueue";
import { config } from "../config";
import { runAiGenerateJob, type AiGeneratePayload } from "./handlers/aiGenerate";

const aiGenerateQueue = new InMemoryQueue<AiGeneratePayload>({
  name: "ai-generate",
  handler: runAiGenerateJob,
  concurrency: config.queueConcurrency,
});

register({
  type: "ai-generate",
  queue: aiGenerateQueue,
  // The dedupe key is computed by the route and passed in the payload via job row,
  // but the queue dedups on the same hash to coalesce within an instance.
  dedupeKeyOf: (p) => p.jobId,
});

export { aiGenerateQueue };
```

> The queue's `dedupeKeyOf` uses `jobId` here because each accepted request already maps to exactly one job row (durable dedup happens before enqueue in the route). This prevents the same job from being processed twice within one instance.

- [ ] **Step 5: Run to verify it passes + typecheck**

Run: `cd ops-runner && npx jest aiGenerate.handler -v && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/queue/handlers/aiGenerate.ts ops-runner/src/queue/registry.ts ops-runner/src/__tests__/aiGenerate.handler.test.ts
git commit -m "feat(ops-runner): ai-generate queue handler + registration"
```

---

### Task 16: Generate + poll endpoints

**Files:**
- Create: `ops-runner/src/http/routes/ai.ts`
- Modify: `ops-runner/src/http/server.ts`
- Test: `ops-runner/src/__tests__/ai.route.test.ts`

- [ ] **Step 1: Write the failing route test**

Create `ops-runner/src/__tests__/ai.route.test.ts`:

```ts
import request from "supertest";
import express from "express";
import aiRoutes from "../http/routes/ai";

jest.mock("../services/jobs/backgroundJobs", () => ({
  enqueueJob: jest.fn(),
  getJob: jest.fn(),
}));
jest.mock("../queue/registry", () => ({
  aiGenerateQueue: { enqueue: jest.fn() },
}));
import { enqueueJob, getJob } from "../services/jobs/backgroundJobs";
import { aiGenerateQueue } from "../queue/registry";

function app() {
  const a = express();
  a.use(express.json());
  a.use(aiRoutes);
  return a;
}

describe("POST /ai/generate", () => {
  beforeEach(() => jest.clearAllMocks());

  it("400s on an unknown prompt key", async () => {
    const res = await request(app()).post("/ai/generate").send({ promptKey: "nope", variables: {} });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(enqueueJob).not.toHaveBeenCalled();
  });

  it("enqueues a new job and returns jobId + deduped:false", async () => {
    (enqueueJob as jest.Mock).mockResolvedValue({ job: { id: "j1" }, deduped: false });
    const res = await request(app())
      .post("/ai/generate")
      .send({ promptKey: "nomination.why_this_matters", variables: { podcast_name: "A", nominee_name: "B" } });
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: false });
    expect(aiGenerateQueue.enqueue).toHaveBeenCalledWith("j1", expect.objectContaining({ jobId: "j1" }));
  });

  it("returns existing job (200, deduped:true) and does NOT re-enqueue", async () => {
    (enqueueJob as jest.Mock).mockResolvedValue({ job: { id: "j1" }, deduped: true });
    const res = await request(app())
      .post("/ai/generate")
      .send({ promptKey: "nomination.why_this_matters", variables: { podcast_name: "A", nominee_name: "B" } });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ jobId: "j1", deduped: true });
    expect(aiGenerateQueue.enqueue).not.toHaveBeenCalled();
  });
});

describe("GET /ai/generations/:id", () => {
  it("404s when the job is missing", async () => {
    (getJob as jest.Mock).mockResolvedValue(null);
    const res = await request(app()).get("/ai/generations/x");
    expect(res.status).toBe(404);
  });

  it("returns status/result/stats/error", async () => {
    (getJob as jest.Mock).mockResolvedValue({
      status: "succeeded", result: { a: 1 }, stats: { attempts: 1 }, error: null,
    });
    const res = await request(app()).get("/ai/generations/j1");
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("succeeded");
    expect(res.body.data.result).toEqual({ a: 1 });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest ai.route -v`
Expected: FAIL (route module missing).

- [ ] **Step 3: Implement `ops-runner/src/http/routes/ai.ts`**

```ts
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { isPromptKey, type PromptKey } from "../../shared";
import { dedupeKeyFor } from "../../services/jobs/dedupe";
import { enqueueJob, getJob } from "../../services/jobs/backgroundJobs";
import { aiGenerateQueue } from "../../queue/registry";
import type { LLMProviderName } from "../../services/llm/types";

const router = Router();
const JOB_TYPE = "ai-generate";

interface GenerateBody {
  promptKey: string;
  variables: Record<string, string>;
  providerOverride?: LLMProviderName;
}

async function acceptOne(body: GenerateBody): Promise<{ jobId: string; deduped: boolean }> {
  const { promptKey, variables, providerOverride } = body;
  const dedupeKey = dedupeKeyFor(promptKey, variables, providerOverride);
  const { job, deduped } = await enqueueJob(JOB_TYPE, dedupeKey, {
    promptKey,
    variables,
    providerOverride: providerOverride ?? null,
  });
  if (!deduped) {
    aiGenerateQueue.enqueue(job.id, {
      jobId: job.id,
      promptKey: promptKey as PromptKey,
      variables,
      providerOverride,
    });
  }
  return { jobId: job.id, deduped };
}

router.post("/ai/generate", async (req, res) => {
  const body = (req.body ?? {}) as GenerateBody;
  if (!isPromptKey(body.promptKey)) {
    res.status(400).json(errorResponse(`Unknown prompt key: ${body.promptKey}`));
    return;
  }
  try {
    const out = await acceptOne(body);
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

router.post("/ai/generate/batch", async (req, res) => {
  const items = (req.body?.items ?? []) as GenerateBody[];
  for (const it of items) {
    if (!isPromptKey(it.promptKey)) {
      res.status(400).json(errorResponse(`Unknown prompt key: ${it.promptKey}`));
      return;
    }
  }
  try {
    const jobs = [];
    for (const it of items) jobs.push(await acceptOne(it));
    res.status(202).json(successResponse({ jobs }));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

router.get("/ai/generations/:id", async (req, res) => {
  try {
    const job = await getJob(req.params.id);
    if (!job) {
      res.status(404).json(errorResponse("Generation not found"));
      return;
    }
    res.status(200).json(
      successResponse({
        status: job.status,
        result: job.result,
        stats: job.stats,
        error: job.error,
      }),
    );
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : String(err)));
  }
});

export default router;
```

- [ ] **Step 4: Mount in `ops-runner/src/http/server.ts`**

```ts
import aiRoutes from "./routes/ai";
// ...
  app.use(promptRoutes);
  app.use(aiRoutes);
```

- [ ] **Step 5: Run to verify it passes + full suite + typecheck**

Run: `cd ops-runner && npx jest ai.route -v && npm run typecheck && npm test`
Expected: PASS (whole suite).

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/http/routes/ai.ts ops-runner/src/http/server.ts ops-runner/src/__tests__/ai.route.test.ts
git commit -m "feat(ops-runner): POST /ai/generate(+batch) + GET /ai/generations/:id"
```

---

### Task 17: Documentation (README + CLAUDE.md)

**Files:**
- Modify: `ops-runner/README.md`
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add an "AI Core" section to `ops-runner/README.md`**

Append a section covering (write real prose, not placeholders):

```markdown
## AI Core

The AI Core turns a registered prompt key + variables into schema-validated content,
runs it as a queued background job, and lets callers poll for the result.

### Endpoints (all require `x-api-key`)

- `POST /ai/generate` — body `{ promptKey, variables, providerOverride? }`.
  Returns `{ jobId, deduped }`. `202` for a newly queued job, `200` if an identical
  in-flight request already exists (same `jobId`, `deduped: true`).
- `POST /ai/generate/batch` — body `{ items: [{ promptKey, variables, providerOverride? }] }`.
  Returns `{ jobs: [{ jobId, deduped }] }`.
- `GET /ai/generations/:id` — returns `{ status, result, stats, error }`.
  Poll until `status` is `succeeded` or `failed`.
- `PATCH /ai/prompts/:key` — update the active prompt row in place (the modal's editor).

All responses use the `{ success, error, data }` envelope.

### Request dedup

Each request hashes `promptKey + canonical(variables) + providerOverride` into a
`dedupe_key`. A partial unique index on `background_jobs` allows at most one active
(`queued`/`running`) job per `(type, dedupe_key)`, so two identical concurrent
requests collapse to one job. Finished jobs do not block fresh identical requests.

### Prompts

Prompt text/model/params/tools live in the `ai_prompts` table (versioned; one active
row per `key`). The code-side `constants/ai_prompt_registry.ts` binds each key to its
Zod output schema (`schemas/seeding/`) and declared variables. To add a prompt key:
1. add the output schema in `schemas/seeding/`,
2. add a registry entry in `constants/ai_prompt_registry.ts`,
3. insert an `ai_prompts` row (migration).
`updatePrompt` edits the active row in place (used by the modal);
`createPromptVersion` is an internal helper that branches a new active version.

### Providers

Providers are registered in `src/services/llm/providerRegistry.ts`. Add one by
creating a file under `src/services/llm/providers/` exporting an `LLMProvider`, then
`registerProvider(...)` in `src/services/llm/index.ts` (only when its API key is set).
Remove = delete the file + registration. The middleware seam (`withTiming`,
`withLogging`) wraps every provider; future tooling (LangChain, perf trackers) plugs
in here.

### Deploying

Required env: `WORKER_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GROK_API_KEY`, `GROK_BASE_URL`. The in-memory
queue backlog is lost on restart; `background_jobs` is the durable record, so clients
re-poll/re-submit as needed.

### Maintaining

`cd ops-runner && npm test` / `npm run typecheck`. Job status + results (and raw
output on failure) live in `background_jobs` for debugging. New migrations must pass
`npm run migrations:check-order`.
```

- [ ] **Step 2: Add a pointer in `CLAUDE.md`**

In the `### Working in ops-runner/` area of `CLAUDE.md`, add one line:

```markdown
- **AI Core** (seeding generation): provider wrapper + prompt registry + structured output + queued generation. See the "AI Core" section in `ops-runner/README.md`.
```

- [ ] **Step 3: Commit + open PR 4**

```bash
git add ops-runner/README.md CLAUDE.md
git commit -m "docs(ops-runner): document AI Core usage, prompts, providers, deploy"
git push -u origin feature/ai-core-generation
gh pr create --base feature/seeding_service --title "AI Core PR4: generation pipeline (background_jobs, structured output, endpoints)" --body "Phase 1 / PR 4. background_jobs migration + dedup, structured-output helper (zod + <=2 retries), ai-generate queue handler, POST /ai/generate(+batch) + GET /ai/generations/:id, seed prompts, and AI Core docs.

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

---

## Final verification (after all 4 PRs)

- [ ] **Run the whole worker suite**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: all green.

- [ ] **Smoke test the running worker (manual, optional)**

```bash
cd ops-runner && WORKER_API_KEY=dev SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ANTHROPIC_API_KEY=... npm start
# in another shell:
curl -s -XPOST localhost:8080/ai/generate -H 'x-api-key: dev' -H 'content-type: application/json' \
  -d '{"promptKey":"nomination.why_this_matters","variables":{"podcast_name":"Acme","nominee_name":"Ada"}}'
# then poll GET /ai/generations/<jobId>
```
Expected: `202` with a `jobId`, then polling transitions `queued`→`running`→`succeeded` with a validated `result`.

---

## Self-review notes (coverage check)

- Shared schemas + registry → Tasks 2–3. Provider wrapper + middleware + pluggable
  registry + SDKs → Tasks 4–8. Prompt assembly + management + PATCH → Tasks 9–11.
  background_jobs + dedup + structured output + queue + endpoints + docs → Tasks 12–17.
- Dedup spec (hash + partial unique index + in-memory coalesce + active-only scope) →
  Task 12 (index), Task 13 (hash + race handling), Task 16 (route dedup behavior).
- ≤2 retries → Task 14 (`MAX_RETRIES = 2`, asserts 3 total calls).
- "Update existing row" vs "new version" → Task 10 (`updatePrompt` allowlist drops
  `version`; `createPromptVersion` increments + flips `is_active`).
- Worker deps isolated from Next app → Task 1 (tsconfig include, `.vercelignore`),
  shared files import only `zod` (Tasks 2–3).
