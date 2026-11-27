# Prompt Management (Phase 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an admin `ai_prompts` API in the Next app (list / get-by-key / in-place update) and wire the SeedingModal prompt editor to it so editing is live, superseding the ops-runner prompt-write paths.

**Architecture:** A thin Next admin API (`pages/api/v2/admin/ai-prompts/*`, `requireAdmin`-gated, service-role) over a testable `promptAdminService`. Updates edit the active row in place (no versioning). Get/list responses augment the DB row with `output_schema` (derived from the Zod schema via `zod-to-json-schema`) and `declared_vars` (from `promptRegistry`). The modal fetches live prompts, blocks save when a declared variable is missing from the prompt, and the ops-runner loses its prompt-write code + the versioning RPC.

**Tech Stack:** Next.js Pages Router + TypeScript, Supabase (service-role), Zod v3, `zod-to-json-schema`, Jest (jsdom), ops-runner (tsx/Jest).

## Global Constraints

- **Gate every commit** on `npm run build` + `npx tsc --noEmit` + `npx jest`. Worker-touching commits also on `cd ops-runner && npm run typecheck && npm test`.
- **App jest baseline:** exactly **4 failed suites / 4 tests** (pre-existing, unrelated: `NominationSignForm.vote`, `useNominationSignatures`, `useTopicEngagement`, `speakers/getServerSideProps`). No NEW failures.
- **ops-runner jest baseline:** all green (currently 80/80) after removals.
- Shared contract files (`schemas/seeding`, `schemas/admin-ops`, `constants/ai_prompt_registry`) import **only zod v3**; the worker reaches them via `ops-runner/src/shared.ts`, never `@/`.
- Never `import "server-only"` (breaks Pages-Router `next build`).
- Migrations must pass `MIGRATION_BASE=dLogos npm run migrations:check-order`.
- App `ProviderName = 'claude' | 'grok' | 'openai'` (note: the worker's canonical name is `gpt`, NOT `openai` — the app normalizer maps to `openai`).
- Record tech debt continually in `docs/tech-debt.md`.
- Remote is `dLogos`; the human pushes branches / opens PRs.

---

## Task 1: Migration — simplify `ai_prompts`

**Files:**
- Create: `supabase/migrations/20260618000000_simplify_ai_prompts.sql`

**Interfaces:**
- Produces: drops the `create_ai_prompt_version(text, jsonb)` RPC and the `ai_prompts.output_structure` column. No code depends on either after this phase.

- [ ] **Step 1: Create the migration file**

```sql
-- Phase 5 simplification of ai_prompts:
--  1. No versioning — the admin API updates the active row in place. Drop the
--     version-management RPC (the worker's only caller is removed in this phase).
--  2. output_structure is vestigial: the output contract is derived from the Zod
--     schema in promptRegistry at generation time (generateStructured appends
--     zodToJsonSchema(outputSchema)). The column has zero readers and was never
--     populated. Drop it.

BEGIN;

DROP FUNCTION IF EXISTS public.create_ai_prompt_version(text, jsonb);

ALTER TABLE public.ai_prompts DROP COLUMN IF EXISTS output_structure;

COMMIT;
```

- [ ] **Step 2: Verify migration order**

Run: `MIGRATION_BASE=dLogos npm run migrations:check-order`
Expected: PASS (new file timestamp `20260618000000` is after develop head `20260617000000`).

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/20260618000000_simplify_ai_prompts.sql
git commit -m "feat(seed): drop ai_prompts versioning RPC + vestigial output_structure column"
```

---

## Task 1.5: Shared provider-name constant

One source of truth for provider names + alias map, imported by both the app and the worker, replacing the two duplicate alias tables. Unify the worker's `gpt` onto the app's `openai`. Keep thin per-caller guards over the one shared lookup.

**Files:**
- Create: `constants/providers.ts`
- Test: `constants/__tests__/providers.test.ts`
- Modify: `components/admin/manage/types.ts` (re-export `ProviderName` from the shared constant)
- Modify: `ops-runner/src/shared.ts` (re-export the constant)
- Modify: `ops-runner/tsconfig.json` (add to `include`)
- Modify: `ops-runner/src/services/llm/types.ts` (`LLMProviderName = ProviderName`)
- Modify: `ops-runner/src/services/llm/providerRegistry.ts` (use shared lookup; delete local alias table)
- Modify: `ops-runner/src/services/llm/providers/openai.ts` (`name: "gpt"` → `"openai"`)
- Modify: `ops-runner/src/__tests__/llm.test.ts` (`gpt` → `openai`)

**Interfaces:**
- Produces: `PROVIDER_NAMES` (tuple), `type ProviderName = 'claude' | 'grok' | 'openai'`, `normalizeProviderName(raw: string): ProviderName | null` (pure lookup; `null` on unknown). Worker `LLMProviderName = ProviderName`; worker `resolveProviderName(raw): LLMProviderName` throws on unknown (guard over the shared lookup).

- [ ] **Step 1: Write the failing test (app)**

```ts
// constants/__tests__/providers.test.ts
import { normalizeProviderName, PROVIDER_NAMES } from '@/constants/providers';

describe('normalizeProviderName', () => {
  it('maps model-family and company names to the canonical ProviderName', () => {
    expect(normalizeProviderName('claude')).toBe('claude');
    expect(normalizeProviderName('anthropic')).toBe('claude');
    expect(normalizeProviderName('grok')).toBe('grok');
    expect(normalizeProviderName('xai')).toBe('grok');
    expect(normalizeProviderName('openai')).toBe('openai');
    expect(normalizeProviderName('gpt')).toBe('openai');
    expect(normalizeProviderName('OpenAI')).toBe('openai'); // case-insensitive
  });
  it('returns null for an unknown name', () => {
    expect(normalizeProviderName('mystery')).toBeNull();
  });
  it('exposes the canonical set', () => {
    expect([...PROVIDER_NAMES]).toEqual(['claude', 'grok', 'openai']);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest constants/__tests__/providers.test.ts`
Expected: FAIL — cannot find module `@/constants/providers`.

- [ ] **Step 3: Create `constants/providers.ts`**

```ts
// constants/providers.ts
// Single source of truth for LLM provider names, shared by the Next app and the
// ops-runner worker (imported via ops-runner/src/shared.ts). Zero dependencies so
// it stays import-clean for the shared contract boundary.

export const PROVIDER_NAMES = ['claude', 'grok', 'openai'] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

// Model-family + company-name aliases → canonical ProviderName.
const PROVIDER_ALIASES: Record<string, ProviderName> = {
  claude: 'claude',
  anthropic: 'claude',
  grok: 'grok',
  xai: 'grok',
  openai: 'openai',
  gpt: 'openai',
};

// Pure lookup guard. Returns null for an unknown name; callers decide whether to
// throw (generation must fail loud) or fall back (display).
export function normalizeProviderName(raw: string): ProviderName | null {
  return PROVIDER_ALIASES[(raw ?? '').toLowerCase()] ?? null;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest constants/__tests__/providers.test.ts`
Expected: PASS.

- [ ] **Step 5: Re-export `ProviderName` from the app types (collapse the duplicate)**

In `components/admin/manage/types.ts`, replace:
```ts
export type ProviderName = 'claude' | 'grok' | 'openai';
```
with:
```ts
import type { ProviderName } from '@/constants/providers';
export type { ProviderName };
```
(Existing `@/components/admin/manage/types` imports keep working; the definition now lives in one place.)

- [ ] **Step 6: Wire the worker to the shared constant**

In `ops-runner/src/shared.ts`, add a line:
```ts
export * from "../../constants/providers";
```

In `ops-runner/tsconfig.json`, add `"../constants/providers.ts"` to the `include` array (next to `"../constants/ai_prompt_registry.ts"`).

In `ops-runner/src/services/llm/types.ts`, replace:
```ts
export type LLMProviderName = "claude" | "gpt" | "grok";
```
with:
```ts
import type { ProviderName } from "../../shared";
export type LLMProviderName = ProviderName;
```

In `ops-runner/src/services/llm/providerRegistry.ts`, delete the local `PROVIDER_ALIASES` table and rewrite `resolveProviderName` to use the shared lookup:
```ts
import { withMiddleware, withLogging, withTiming } from "./middleware";
import type { LLMProvider, LLMProviderName, Middleware } from "./types";
import { normalizeProviderName } from "../../shared";

const providers = new Map<LLMProviderName, LLMProvider>();
const defaultMiddleware: Middleware[] = [withTiming, withLogging];

export function registerProvider(provider: LLMProvider): void {
  providers.set(provider.name, provider);
}

export function unregisterProvider(name: LLMProviderName): void {
  providers.delete(name);
}

// Map either code-side names (claude/gpt/grok) or the ai_prompts column convention
// (anthropic/openai/xai) to the canonical LLMProviderName. Throws on unknown so
// generation fails loud rather than silently picking the wrong model.
export function resolveProviderName(raw: string): LLMProviderName {
  const name = normalizeProviderName(raw);
  if (!name) throw new Error(`Unknown LLM provider name: ${raw}`);
  return name;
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

In `ops-runner/src/services/llm/providers/openai.ts`, change `name: "gpt",` to `name: "openai",` (leave `DEFAULT_MODEL = "gpt-5"` — that is a model id, not a provider name).

In `ops-runner/src/__tests__/llm.test.ts`, replace the `gpt` provider-name strings with `openai`:
- `(["claude", "gpt", "grok"] as const)` → `(["claude", "openai", "grok"] as const)`
- `registerProvider(fakeProvider("gpt"));` → `registerProvider(fakeProvider("openai"));`
- `unregisterProvider("gpt");` → `unregisterProvider("openai");`
- `getLLM("gpt")).toThrow("LLM provider not available: gpt")` → `getLLM("openai")).toThrow("LLM provider not available: openai")`
- `expect(resolveProviderName("gpt")).toBe("gpt");` → `expect(resolveProviderName("gpt")).toBe("openai");`
- `expect(resolveProviderName("openai")).toBe("gpt");` → `expect(resolveProviderName("openai")).toBe("openai");`

- [ ] **Step 7: Gate (both projects)**

Run: `npm run build && npx tsc --noEmit && npx jest constants/__tests__/providers.test.ts`
Run: `cd ops-runner && npm run typecheck && npm test`
Expected: app build/tsc clean, provider test passes; worker typecheck clean, all worker tests green (llm.test.ts updated).

- [ ] **Step 8: Commit**

```bash
git add constants/providers.ts constants/__tests__/providers.test.ts components/admin/manage/types.ts ops-runner/src/shared.ts ops-runner/tsconfig.json ops-runner/src/services/llm/ ops-runner/src/__tests__/llm.test.ts
git commit -m "refactor: share provider-name constant across app + worker (unify gpt→openai)"
```

---

## Task 2: `promptAdminService` + shared types

**Files:**
- Create: `services/aiPrompts/types.ts`
- Create: `services/aiPrompts/promptAdminService.ts`
- Test: `services/aiPrompts/__tests__/promptAdminService.test.ts`
- Modify: `package.json` (add `zod-to-json-schema`)

**Interfaces:**
- Consumes: `promptRegistry`, `isPromptKey` from `@/constants/ai_prompt_registry`; `ProviderName` + `normalizeProviderName` from `@/constants/providers` (Task 1.5); `SupabaseClient` from `@supabase/supabase-js`; `zodToJsonSchema` from `zod-to-json-schema`.
- Produces:
  - `type AdminPromptRow` and `type PromptUpdateInput` (in `types.ts`).
  - `listActivePrompts(client: SupabaseClient): Promise<AdminPromptRow[]>`
  - `getActivePromptByKey(client: SupabaseClient, key: string): Promise<AdminPromptRow | null>`
  - `updateActivePrompt(client: SupabaseClient, key: string, input: PromptUpdateInput): Promise<AdminPromptRow | null>` (null = no active row for key)

- [ ] **Step 1: Add the dependency**

Run: `npm install zod-to-json-schema@^3.25.2`
Expected: `package.json` gains `"zod-to-json-schema": "^3.25.2"`; install succeeds.

- [ ] **Step 2: Create `services/aiPrompts/types.ts`**

```ts
// services/aiPrompts/types.ts
//
// The single wire shape for the admin ai_prompts API. Reused by the route,
// promptAdminService, promptClient, and the SeedingModal editor.

import type { ProviderName } from '@/constants/providers';

export type AdminPromptRow = {
  id: string;
  key: string;
  version: number;
  is_active: boolean;
  system_prompt: string | null;
  user_prompt: string | null;
  provider: ProviderName;                 // normalized from the DB free-text column
  model: string | null;
  tools: unknown;                         // jsonb passthrough
  model_params: Record<string, unknown>;
  description: string | null;
  // Derived, read-only. null for keys not in promptRegistry (e.g. Phase-6 podcast).
  output_schema: Record<string, unknown> | null;   // JSON Schema from outputSchema
  declared_vars: string[] | null;                  // promptRegistry[key].declaredVars
};

// Editable fields accepted by PUT. The modal sends system_prompt/user_prompt/provider.
export type PromptUpdateInput = {
  system_prompt?: string | null;
  user_prompt?: string | null;
  provider?: ProviderName;
  model?: string | null;
  model_params?: Record<string, unknown>;
  tools?: unknown;
  description?: string | null;
};
```

- [ ] **Step 3: Write the failing test**

```ts
// services/aiPrompts/__tests__/promptAdminService.test.ts
import {
  listActivePrompts,
  getActivePromptByKey,
  updateActivePrompt,
} from '@/services/aiPrompts/promptAdminService';

// A registered key (in constants/ai_prompt_registry.ts) and an unregistered one.
const REGISTERED = 'nomination.why_this_matters';
const UNREGISTERED = 'podcast.categories';

function rawRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    key: REGISTERED,
    version: 1,
    is_active: true,
    system_prompt: 'sys {{podcast_name}}',
    user_prompt: 'why {{nominee_name}} on {{podcast_name}}',
    provider: 'claude',
    model: 'claude-opus-4-8',
    tools: [],
    model_params: { temperature: 0.4 },
    description: null,
    ...overrides,
  };
}

// Chainable Supabase mock. `listResult` resolves when the builder is awaited
// directly (list path); `singleResult` resolves via .maybeSingle() (get/update).
function makeClient({ listResult, singleResult }: { listResult?: unknown; singleResult?: unknown }) {
  const chain: Record<string, unknown> = {};
  chain.select = jest.fn(() => chain);
  chain.eq = jest.fn(() => chain);
  chain.update = jest.fn(() => chain);
  chain.maybeSingle = jest.fn().mockResolvedValue(singleResult);
  (chain as { then?: unknown }).then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(listResult).then(resolve);
  const from = jest.fn(() => chain);
  return { client: { from } as unknown as import('@supabase/supabase-js').SupabaseClient, chain };
}

describe('getActivePromptByKey', () => {
  it('returns null when there is no active row', async () => {
    const { client } = makeClient({ singleResult: { data: null, error: null } });
    expect(await getActivePromptByKey(client, REGISTERED)).toBeNull();
  });

  it('augments a registered key with output_schema and declared_vars', async () => {
    const { client } = makeClient({ singleResult: { data: rawRow(), error: null } });
    const row = await getActivePromptByKey(client, REGISTERED);
    expect(row).not.toBeNull();
    expect(row!.provider).toBe('claude');
    expect(row!.declared_vars).toEqual(['podcast_name', 'nominee_name']);
    expect(row!.output_schema).toBeTruthy();
    expect(row!.output_schema).not.toHaveProperty('$schema'); // envelope stripped
  });

  it('returns null derived metadata for an unregistered key', async () => {
    const { client } = makeClient({
      singleResult: { data: rawRow({ key: UNREGISTERED, provider: 'anthropic' }), error: null },
    });
    const row = await getActivePromptByKey(client, UNREGISTERED);
    expect(row!.provider).toBe('claude');       // normalized from 'anthropic'
    expect(row!.output_schema).toBeNull();
    expect(row!.declared_vars).toBeNull();
  });

  it('throws when Supabase returns an error', async () => {
    const { client } = makeClient({ singleResult: { data: null, error: { message: 'boom' } } });
    await expect(getActivePromptByKey(client, REGISTERED)).rejects.toThrow('boom');
  });
});

describe('listActivePrompts', () => {
  it('returns augmented rows', async () => {
    const { client, chain } = makeClient({ listResult: { data: [rawRow()], error: null } });
    const rows = await listActivePrompts(client);
    expect(rows).toHaveLength(1);
    expect(rows[0].declared_vars).toEqual(['podcast_name', 'nominee_name']);
    expect(chain.eq).toHaveBeenCalledWith('is_active', true);
  });
});

describe('updateActivePrompt', () => {
  it('updates the active row in place and returns the augmented row', async () => {
    const updated = rawRow({ user_prompt: 'edited {{nominee_name}} {{podcast_name}}' });
    const { client, chain } = makeClient({ singleResult: { data: updated, error: null } });
    const row = await updateActivePrompt(client, REGISTERED, {
      user_prompt: 'edited {{nominee_name}} {{podcast_name}}',
      provider: 'grok',
    });
    expect(row!.user_prompt).toContain('edited');
    // updated with the patch + updated_at; matched on key + is_active
    const patch = (chain.update as jest.Mock).mock.calls[0][0];
    expect(patch).toHaveProperty('user_prompt');
    expect(patch).toHaveProperty('provider', 'grok');
    expect(patch).toHaveProperty('updated_at');
    expect(chain.eq).toHaveBeenCalledWith('key', REGISTERED);
    expect(chain.eq).toHaveBeenCalledWith('is_active', true);
  });

  it('returns null when no active row matched', async () => {
    const { client } = makeClient({ singleResult: { data: null, error: null } });
    expect(await updateActivePrompt(client, REGISTERED, { user_prompt: 'x' })).toBeNull();
  });
});
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npx jest services/aiPrompts/__tests__/promptAdminService.test.ts`
Expected: FAIL — cannot find module `promptAdminService`.

- [ ] **Step 5: Implement `services/aiPrompts/promptAdminService.ts`**

```ts
// services/aiPrompts/promptAdminService.ts
//
// Admin-only management of the ai_prompts table (service-role). Read + in-place
// update; no versioning. Get/list responses are augmented with the Zod-derived
// output schema and declared variables from the prompt registry.

import type { SupabaseClient } from '@supabase/supabase-js';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { promptRegistry, isPromptKey } from '@/constants/ai_prompt_registry';
import { normalizeProviderName } from '@/constants/providers';
import type { AdminPromptRow, PromptUpdateInput } from '@/services/aiPrompts/types';

// Drop the JSON-Schema envelope noise so the editor shows a clean shape.
function stripEnvelope(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== 'object') return {};
  const { $schema, ...rest } = schema as Record<string, unknown>;
  return rest;
}

function augment(raw: Record<string, unknown>): AdminPromptRow {
  const key = String(raw.key);
  const entry = isPromptKey(key) ? promptRegistry[key] : null;
  return {
    id: String(raw.id),
    key,
    version: Number(raw.version),
    is_active: Boolean(raw.is_active),
    system_prompt: (raw.system_prompt as string | null) ?? null,
    user_prompt: (raw.user_prompt as string | null) ?? null,
    provider: normalizeProviderName(String(raw.provider ?? '')) ?? 'claude',
    model: (raw.model as string | null) ?? null,
    tools: raw.tools ?? [],
    model_params: (raw.model_params as Record<string, unknown>) ?? {},
    description: (raw.description as string | null) ?? null,
    output_schema: entry ? stripEnvelope(zodToJsonSchema(entry.outputSchema)) : null,
    declared_vars: entry ? entry.declaredVars : null,
  };
}

export async function listActivePrompts(client: SupabaseClient): Promise<AdminPromptRow[]> {
  const { data, error } = await client.from('ai_prompts').select('*').eq('is_active', true);
  if (error) throw new Error(error.message);
  return ((data as Record<string, unknown>[]) ?? []).map(augment);
}

export async function getActivePromptByKey(
  client: SupabaseClient,
  key: string,
): Promise<AdminPromptRow | null> {
  const { data, error } = await client
    .from('ai_prompts')
    .select('*')
    .eq('key', key)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? augment(data as Record<string, unknown>) : null;
}

export async function updateActivePrompt(
  client: SupabaseClient,
  key: string,
  input: PromptUpdateInput,
): Promise<AdminPromptRow | null> {
  const { data, error } = await client
    .from('ai_prompts')
    .update({ ...input, updated_at: new Date().toISOString() })
    .eq('key', key)
    .eq('is_active', true)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? augment(data as Record<string, unknown>) : null;
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx jest services/aiPrompts/__tests__/promptAdminService.test.ts`
Expected: PASS (all cases).

- [ ] **Step 7: Gate + commit**

```bash
npx tsc --noEmit && npx jest services/aiPrompts
git add package.json package-lock.json services/aiPrompts/types.ts services/aiPrompts/promptAdminService.ts services/aiPrompts/__tests__/promptAdminService.test.ts
git commit -m "feat(seed): admin ai_prompts service (list/get/in-place update + schema augmentation)"
```

---

## Task 3: Admin API routes + route tests

**Files:**
- Create: `pages/api/v2/admin/ai-prompts/index.ts`
- Create: `pages/api/v2/admin/ai-prompts/[key].ts`
- Test: `pages/api/v2/admin/ai-prompts/__tests__/aiPromptsRoutes.test.ts`

**Interfaces:**
- Consumes: `requireAdmin` from `@/pages/api/v2/admin/_shared/adminGate` (returns `{ adminEmail, serviceClient } | null`); the Task 2 service functions; `successResponse`/`errorResponse` from `@/utils/apiHelpers`; `ApiResponse` from `@/types/api`.
- Produces: `GET /api/v2/admin/ai-prompts` (list), `GET|PUT /api/v2/admin/ai-prompts/[key]`.

- [ ] **Step 1: Implement `pages/api/v2/admin/ai-prompts/index.ts`**

```ts
import type { NextApiRequest, NextApiResponse } from 'next';
import type { ApiResponse } from '@/types/api';
import { successResponse, errorResponse } from '@/utils/apiHelpers';
import { requireAdmin } from '@/pages/api/v2/admin/_shared/adminGate';
import { listActivePrompts } from '@/services/aiPrompts/promptAdminService';

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ['GET'] });
  if (!gate) return;
  try {
    const rows = await listActivePrompts(gate.serviceClient);
    res.status(200).json(successResponse(rows));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : 'Internal error'));
  }
}
```

- [ ] **Step 2: Implement `pages/api/v2/admin/ai-prompts/[key].ts`**

```ts
import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import type { ApiResponse } from '@/types/api';
import { successResponse, errorResponse } from '@/utils/apiHelpers';
import { requireAdmin } from '@/pages/api/v2/admin/_shared/adminGate';
import { getActivePromptByKey, updateActivePrompt } from '@/services/aiPrompts/promptAdminService';

const UpdateSchema = z
  .object({
    system_prompt: z.string().nullable().optional(),
    user_prompt: z.string().nullable().optional(),
    provider: z.enum(['claude', 'grok', 'openai']).optional(),
    model: z.string().nullable().optional(),
    model_params: z.record(z.unknown()).optional(),
    tools: z.unknown().optional(),
    description: z.string().nullable().optional(),
  })
  .strict();

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ['GET', 'PUT'] });
  if (!gate) return;

  const key = typeof req.query.key === 'string' ? req.query.key : '';
  if (!key) {
    res.status(400).json(errorResponse('key is required'));
    return;
  }

  try {
    if (req.method === 'GET') {
      const row = await getActivePromptByKey(gate.serviceClient, key);
      if (!row) {
        res.status(404).json(errorResponse(`No active prompt for key: ${key}`));
        return;
      }
      res.status(200).json(successResponse(row));
      return;
    }

    // PUT
    const parsed = UpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
      return;
    }
    const row = await updateActivePrompt(gate.serviceClient, key, parsed.data);
    if (!row) {
      res.status(404).json(errorResponse(`No active prompt for key: ${key}`));
      return;
    }
    res.status(200).json(successResponse(row));
  } catch (err) {
    res.status(500).json(errorResponse(err instanceof Error ? err.message : 'Internal error'));
  }
}
```

- [ ] **Step 3: Write the failing route test**

```ts
// pages/api/v2/admin/ai-prompts/__tests__/aiPromptsRoutes.test.ts
jest.mock('@/pages/api/v2/admin/_shared/adminGate', () => ({ requireAdmin: jest.fn() }));
jest.mock('@/services/aiPrompts/promptAdminService', () => ({
  listActivePrompts: jest.fn(),
  getActivePromptByKey: jest.fn(),
  updateActivePrompt: jest.fn(),
}));

import { requireAdmin } from '@/pages/api/v2/admin/_shared/adminGate';
import {
  listActivePrompts,
  getActivePromptByKey,
  updateActivePrompt,
} from '@/services/aiPrompts/promptAdminService';
import listHandler from '@/pages/api/v2/admin/ai-prompts/index';
import keyHandler from '@/pages/api/v2/admin/ai-prompts/[key]';

function mockReqRes(method: string, query: Record<string, unknown> = {}, body: unknown = undefined) {
  const req = { method, query, body } as never;
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
  };
  return { req, res };
}

const okGate = { adminEmail: 'a@dlogos.xyz', serviceClient: {} };

beforeEach(() => jest.clearAllMocks());

describe('GET /ai-prompts (list)', () => {
  it('bails when the admin gate fails (gate already responded)', async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(null);
    const { req, res } = mockReqRes('GET');
    await listHandler(req, res as never);
    expect(listActivePrompts).not.toHaveBeenCalled();
  });

  it('returns the augmented rows on success', async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (listActivePrompts as jest.Mock).mockResolvedValue([{ key: 'k' }]);
    const { req, res } = mockReqRes('GET');
    await listHandler(req, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ success: true, error: null, data: [{ key: 'k' }] });
  });
});

describe('GET /ai-prompts/[key]', () => {
  it('404s when there is no active prompt', async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (getActivePromptByKey as jest.Mock).mockResolvedValue(null);
    const { req, res } = mockReqRes('GET', { key: 'nomination.why_this_matters' });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(404);
  });

  it('returns the row on success', async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (getActivePromptByKey as jest.Mock).mockResolvedValue({ key: 'nomination.why_this_matters' });
    const { req, res } = mockReqRes('GET', { key: 'nomination.why_this_matters' });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(200);
    expect((res.body as { data: unknown }).data).toEqual({ key: 'nomination.why_this_matters' });
  });
});

describe('PUT /ai-prompts/[key]', () => {
  it('400s on an unknown field (strict schema)', async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    const { req, res } = mockReqRes('PUT', { key: 'k' }, { bogus: true });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(400);
    expect(updateActivePrompt).not.toHaveBeenCalled();
  });

  it('updates and returns the row', async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (updateActivePrompt as jest.Mock).mockResolvedValue({ key: 'k', user_prompt: 'new' });
    const { req, res } = mockReqRes('PUT', { key: 'k' }, { user_prompt: 'new', provider: 'grok' });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(200);
    expect(updateActivePrompt).toHaveBeenCalledWith({}, 'k', { user_prompt: 'new', provider: 'grok' });
  });

  it('404s when update matches no active row', async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (updateActivePrompt as jest.Mock).mockResolvedValue(null);
    const { req, res } = mockReqRes('PUT', { key: 'k' }, { user_prompt: 'new' });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(404);
  });
});
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest pages/api/v2/admin/ai-prompts`
Expected: PASS (all cases).

- [ ] **Step 5: Gate + commit**

```bash
npm run build && npx tsc --noEmit && npx jest pages/api/v2/admin/ai-prompts
git add pages/api/v2/admin/ai-prompts
git commit -m "feat(seed): admin ai-prompts API routes (GET list, GET/PUT by key)"
```

---

## Task 4: Browser `promptClient`

**Files:**
- Create: `components/admin/manage/SeedingModal/promptClient.ts`
- Test: `components/admin/manage/SeedingModal/__tests__/promptClient.test.ts`

**Interfaces:**
- Consumes: `AdminPromptRow`, `PromptUpdateInput` from `@/services/aiPrompts/types`.
- Produces (raw fetch fns — these are the TanStack query/mutation fns in Task 4.5):
  - `fetchActivePrompts(accessToken: string): Promise<AdminPromptRow[]>` (GET list)
  - `savePromptEdits(key: string, patch: PromptUpdateInput, accessToken: string): Promise<AdminPromptRow>`

- [ ] **Step 1: Write the failing test**

```ts
// components/admin/manage/SeedingModal/__tests__/promptClient.test.ts
import { fetchActivePrompts, savePromptEdits } from '@/components/admin/manage/SeedingModal/promptClient';

const okJson = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });
const errJson = (status: number, error: string) => ({ ok: false, status, json: async () => ({ success: false, error, data: null }) });

afterEach(() => jest.restoreAllMocks());

describe('fetchActivePrompts', () => {
  it('GETs the list with a bearer token and returns the array', async () => {
    const fetchMock = jest.fn().mockResolvedValue(okJson([{ key: 'nomination.updates' }]));
    global.fetch = fetchMock as never;
    const rows = await fetchActivePrompts('tok');
    expect(rows).toEqual([{ key: 'nomination.updates' }]);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/admin/ai-prompts',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer tok' }),
      }),
    );
  });

  it('throws on an error response', async () => {
    global.fetch = jest.fn().mockResolvedValue(errJson(500, 'nope')) as never;
    await expect(fetchActivePrompts('tok')).rejects.toThrow('nope');
  });
});

describe('savePromptEdits', () => {
  it('PUTs the patch as JSON and returns the updated row', async () => {
    const fetchMock = jest.fn().mockResolvedValue(okJson({ key: 'k', user_prompt: 'new' }));
    global.fetch = fetchMock as never;
    const row = await savePromptEdits('k', { user_prompt: 'new', provider: 'grok' }, 'tok');
    expect(row.user_prompt).toBe('new');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('PUT');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ user_prompt: 'new', provider: 'grok' });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/promptClient.test.ts`
Expected: FAIL — cannot find module `promptClient`.

- [ ] **Step 3: Implement `components/admin/manage/SeedingModal/promptClient.ts`**

```ts
// components/admin/manage/SeedingModal/promptClient.ts
// Browser client for the admin ai_prompts API. Same envelope/auth pattern as
// seedClient.ts. Never talks to the worker — the Next route owns prompt logic.

import type { AdminPromptRow, PromptUpdateInput } from '@/services/aiPrompts/types';

async function request<T>(url: string, init: RequestInit, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json?.error || `HTTP ${res.status}`);
  return json.data as T;
}

export function fetchActivePrompts(accessToken: string): Promise<AdminPromptRow[]> {
  return request<AdminPromptRow[]>('/api/v2/admin/ai-prompts', { method: 'GET' }, accessToken);
}

export function savePromptEdits(
  key: string,
  patch: PromptUpdateInput,
  accessToken: string,
): Promise<AdminPromptRow> {
  return request<AdminPromptRow>(
    `/api/v2/admin/ai-prompts/${encodeURIComponent(key)}`,
    { method: 'PUT', body: JSON.stringify(patch) },
    accessToken,
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/promptClient.test.ts`
Expected: PASS.

- [ ] **Step 5: Gate + commit**

```bash
npx tsc --noEmit && npx jest components/admin/manage/SeedingModal/__tests__/promptClient.test.ts
git add components/admin/manage/SeedingModal/promptClient.ts components/admin/manage/SeedingModal/__tests__/promptClient.test.ts
git commit -m "feat(seed): browser client for the admin ai-prompts API"
```

---

## Task 4.5: TanStack Query hooks for prompts

Per the CLAUDE.md data-fetching standard, the modal reads/writes prompts through TanStack Query, not raw fetch + `useState`. One list query (server state) + one save mutation (cache reconcile on success + invalidate). Full optimistic-with-rollback is deferred — the editor's local draft already gives instant feedback.

**Files:**
- Modify: `lib/queryKeys.ts` (add `adminPromptKeys`)
- Create: `hooks/queries/useAdminPrompts.ts`
- Test: `hooks/queries/__tests__/useAdminPrompts.test.tsx`

**Interfaces:**
- Consumes: `fetchActivePrompts`, `savePromptEdits` (Task 4); `useAccessToken`; `adminPromptKeys`; `AdminPromptRow`, `PromptUpdateInput`.
- Produces:
  - `useAdminPromptsQuery(): { byKey: Record<string, AdminPromptRow>; isLoading: boolean; error: Error | null }`
  - `useSavePromptMutation(): UseMutationResult<AdminPromptRow, Error, { key: string; patch: PromptUpdateInput }>`

- [ ] **Step 1: Add the key factory to `lib/queryKeys.ts`**

Append:
```ts
export const adminPromptKeys = {
  list: () => ['admin', 'ai-prompts', 'list'] as const,
} as const;
```

- [ ] **Step 2: Write the failing test**

```tsx
// hooks/queries/__tests__/useAdminPrompts.test.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import React from 'react';

jest.mock('@/hooks/useAccessToken', () => ({ useAccessToken: () => ({ accessToken: 'tok' }) }));
jest.mock('@/components/admin/manage/SeedingModal/promptClient', () => ({
  fetchActivePrompts: jest.fn(),
  savePromptEdits: jest.fn(),
}));

import { fetchActivePrompts, savePromptEdits } from '@/components/admin/manage/SeedingModal/promptClient';
import { useAdminPromptsQuery, useSavePromptMutation } from '@/hooks/queries/useAdminPrompts';
import { adminPromptKeys } from '@/lib/queryKeys';

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const ROW = { key: 'nomination.updates', user_prompt: 'old', provider: 'claude' };

beforeEach(() => jest.clearAllMocks());

it('useAdminPromptsQuery indexes active prompts by key', async () => {
  (fetchActivePrompts as jest.Mock).mockResolvedValue([ROW]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useAdminPromptsQuery(), { wrapper: wrapper(client) });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.byKey['nomination.updates']).toEqual(ROW);
});

it('useSavePromptMutation patches the list cache with the returned row', async () => {
  (savePromptEdits as jest.Mock).mockResolvedValue({ ...ROW, user_prompt: 'new' });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(adminPromptKeys.list(), [ROW]);
  const { result } = renderHook(() => useSavePromptMutation(), { wrapper: wrapper(client) });
  await act(async () => { await result.current.mutateAsync({ key: ROW.key, patch: { user_prompt: 'new' } }); });
  expect(savePromptEdits).toHaveBeenCalledWith(ROW.key, { user_prompt: 'new' }, 'tok');
  const cached = client.getQueryData(adminPromptKeys.list()) as Array<{ key: string; user_prompt: string }>;
  expect(cached.find((p) => p.key === ROW.key)?.user_prompt).toBe('new');
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx jest hooks/queries/__tests__/useAdminPrompts.test.tsx`
Expected: FAIL — cannot find module `useAdminPrompts`.

- [ ] **Step 4: Implement `hooks/queries/useAdminPrompts.ts`**

```ts
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAccessToken } from '@/hooks/useAccessToken';
import { adminPromptKeys } from '@/lib/queryKeys';
import { fetchActivePrompts, savePromptEdits } from '@/components/admin/manage/SeedingModal/promptClient';
import type { AdminPromptRow, PromptUpdateInput } from '@/services/aiPrompts/types';

// Active prompts indexed by key. Server state lives in the query cache; the editor
// keeps its own draft state separately.
export function useAdminPromptsQuery() {
  const { accessToken } = useAccessToken();
  const query = useQuery({
    queryKey: adminPromptKeys.list(),
    queryFn: () => fetchActivePrompts(accessToken as string),
    enabled: !!accessToken,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
  const byKey = useMemo(() => {
    const map: Record<string, AdminPromptRow> = {};
    for (const row of query.data ?? []) map[row.key] = row;
    return map;
  }, [query.data]);
  return { byKey, isLoading: query.isLoading, error: (query.error as Error | null) ?? null };
}

export function useSavePromptMutation() {
  const { accessToken } = useAccessToken();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, patch }: { key: string; patch: PromptUpdateInput }) =>
      savePromptEdits(key, patch, accessToken as string),
    // Server returns the canonical updated row — reconcile the list cache with it.
    onSuccess: (row) => {
      queryClient.setQueryData<AdminPromptRow[]>(adminPromptKeys.list(), (prev) =>
        prev ? prev.map((p) => (p.key === row.key ? row : p)) : prev,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: adminPromptKeys.list() });
    },
  });
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx jest hooks/queries/__tests__/useAdminPrompts.test.tsx`
Expected: PASS.

- [ ] **Step 6: Gate + commit**

```bash
npx tsc --noEmit && npx jest hooks/queries/__tests__/useAdminPrompts.test.tsx
git add lib/queryKeys.ts hooks/queries/useAdminPrompts.ts hooks/queries/__tests__/useAdminPrompts.test.tsx
git commit -m "feat(seed): TanStack query + mutation hooks for admin prompts"
```

---

## Task 5: `findMissingDeclaredVars` helper

**Files:**
- Create: `components/admin/manage/SeedingModal/promptVars.ts`
- Test: `components/admin/manage/SeedingModal/__tests__/promptVars.test.ts`

**Interfaces:**
- Produces: `findMissingDeclaredVars(declaredVars: string[], ...texts: string[]): string[]` — returns the declared variables that do not appear as a `{{var}}` token in any of the provided text blobs, preserving declaration order.

- [ ] **Step 1: Write the failing test**

```ts
// components/admin/manage/SeedingModal/__tests__/promptVars.test.ts
import { findMissingDeclaredVars } from '@/components/admin/manage/SeedingModal/promptVars';

describe('findMissingDeclaredVars', () => {
  it('returns [] when every declared var appears (across system + user)', () => {
    const missing = findMissingDeclaredVars(
      ['podcast_name', 'nominee_name'],
      'system mentions {{podcast_name}}',
      'user mentions {{nominee_name}}',
    );
    expect(missing).toEqual([]);
  });

  it('reports vars absent from all texts, in declared order', () => {
    const missing = findMissingDeclaredVars(
      ['podcast_name', 'nominee_name', 'x_handle'],
      'only {{nominee_name}} here',
    );
    expect(missing).toEqual(['podcast_name', 'x_handle']);
  });

  it('tolerates inner whitespace in tokens ({{ var }})', () => {
    expect(findMissingDeclaredVars(['podcast_name'], 'hi {{ podcast_name }}')).toEqual([]);
  });

  it('returns [] for an empty declared list', () => {
    expect(findMissingDeclaredVars([], '')).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/promptVars.test.ts`
Expected: FAIL — cannot find module `promptVars`.

- [ ] **Step 3: Implement `components/admin/manage/SeedingModal/promptVars.ts`**

```ts
// components/admin/manage/SeedingModal/promptVars.ts
// Validation helper: which declared variables are missing from the prompt text.
// The registry's declaredVars are authoritative; an edited prompt must contain a
// {{token}} for each, or generation silently degrades.

export function findMissingDeclaredVars(declaredVars: string[], ...texts: string[]): string[] {
  const present = new Set<string>();
  const re = /\{\{\s*(\w+)\s*\}\}/g;
  for (const text of texts) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text ?? '')) !== null) present.add(m[1]);
  }
  return declaredVars.filter((v) => !present.has(v));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/promptVars.test.ts`
Expected: PASS.

- [ ] **Step 5: Gate + commit**

```bash
npx tsc --noEmit && npx jest components/admin/manage/SeedingModal/__tests__/promptVars.test.ts
git add components/admin/manage/SeedingModal/promptVars.ts components/admin/manage/SeedingModal/__tests__/promptVars.test.ts
git commit -m "feat(seed): missing-declared-variable detector for the prompt editor"
```

---

## Task 6: Wire the SeedingModal editor to the live API

This is the central task. It rewires `useSeedingFlow` to fetch live prompts and save in-place, removes the inert override/forceRegenerate controls, switches the read-only panel to the derived schema, and deletes the dead `defaults.ts`. All three files change together so the build stays green at the commit.

**Files:**
- Modify: `components/admin/manage/SeedingModal/useSeedingFlow.ts`
- Modify: `components/admin/manage/SeedingModal/steps/ConfigureStep.tsx`
- Modify: `components/admin/manage/SeedingModal/SeedingModal.tsx`
- Delete: `services/aiPrompts/defaults.ts`
- Test: `components/admin/manage/SeedingModal/__tests__/useSeedingFlow.prompts.test.tsx`

**Interfaces:**
- Consumes: `useAdminPromptsQuery`, `useSavePromptMutation` (Task 4.5); `findMissingDeclaredVars` (Task 5).
- Produces: a `useSeedingFlow` whose returned object **no longer** exposes `forceRegenerate`, `setForceRegenerate`, `overrides`, or `ensureEditState`; `storedPrompts: Record<string, AdminPromptRow>` derived from `useAdminPromptsQuery().byKey`; `EditState = { draftUser; draftSystem; draftProvider: ProviderName; saving: boolean; savedAt: number | null }`; the draft is seeded by an effect on accordion open; live `handleSavePromptEdits` via the save mutation.

- [ ] **Step 1: `useSeedingFlow.ts` — imports & types**

Replace the legacy/defaults imports:

```ts
import { AI_PROMPT_DEFAULTS_BY_KEY } from '@/services/aiPrompts/defaults';
import { submitGenerate, submitSave, pollJob } from '@/components/admin/manage/SeedingModal/seedClient';
```
with:
```ts
import { submitGenerate, submitSave, pollJob } from '@/components/admin/manage/SeedingModal/seedClient';
import { useAdminPromptsQuery, useSavePromptMutation } from '@/hooks/queries/useAdminPrompts';
import { findMissingDeclaredVars } from '@/components/admin/manage/SeedingModal/promptVars';
```

In the `import type { ... } from '@/components/admin/manage/types'` line, drop `PromptOverride` (no longer used) and ensure `ProviderName` is imported there (add it explicitly to that type import). `useSeedingFlow` no longer needs to import `AdminPromptRow` — the typed map comes from `useAdminPromptsQuery().byKey`.

Delete the `StoredPrompt` type and replace `EditState`:

```ts
export type EditState = {
  draftUser: string;
  draftSystem: string;
  draftProvider: ProviderName;
  saving: boolean;
  savedAt: number | null;
};
```

(Remove the `StoredPrompt = { ... }` block entirely.)

- [ ] **Step 2: `useSeedingFlow.ts` — remove inert state; source prompts from the query**

Delete these lines:
```ts
const [forceRegenerate, setForceRegenerate] = useState(true);  // default ON per spec
```
```ts
const [overrides] = useState<Record<string, PromptOverride | null>>({});
```
Replace the `storedPrompts` state declaration:
```ts
const [storedPrompts, setStoredPrompts] = useState<Record<string, StoredPrompt>>({});
```
with the query-backed source + the save mutation:
```ts
const { byKey: storedPrompts } = useAdminPromptsQuery();
const savePrompt = useSavePromptMutation();
```
Delete the entire `useEffect` that seeds `storedPrompts` from `AI_PROMPT_DEFAULTS_BY_KEY` (the block starting `// Seed the prompt editor with in-code defaults.` through its closing `}, [props.surface]);`).

- [ ] **Step 3: `useSeedingFlow.ts` — seed the draft from the query (effect)**

Remove the `ensureEditState` `useCallback` entirely and replace it with an effect that seeds the open section's draft once its prompt is in the query cache:

```ts
// Seed the editor draft for the open section once its prompt is in the cache.
useEffect(() => {
  if (!openAccordionId) return;
  const section = sections.find((s) => s.id === openAccordionId);
  const promptKey = section?.ai?.promptKey;
  const stored = promptKey ? storedPrompts[promptKey] : undefined;
  if (!stored) return;
  setEdits((prev) => (prev[openAccordionId] ? prev : {
    ...prev,
    [openAccordionId]: {
      draftUser: stored.user_prompt ?? '',
      draftSystem: stored.system_prompt ?? '',
      draftProvider: stored.provider,
      saving: false,
      savedAt: null,
    },
  }));
}, [openAccordionId, storedPrompts, sections]);
```

- [ ] **Step 4: `useSeedingFlow.ts` — live `handleSavePromptEdits`**

Replace the stub `handleSavePromptEdits` (the `toast(...editing arrives in Phase 5)` version) with:

```ts
// Persist edits. system/user prompt + provider save to the active row in place
// (no versioning) via the mutation; its onSuccess reconciles the query cache, so
// storedPrompts re-derives. Blocks the save if a declared variable is missing.
const handleSavePromptEdits = useCallback(async (sectionId: string) => {
  const section = sections.find((s) => s.id === sectionId);
  const promptKey = section?.ai?.promptKey;
  const stored = promptKey ? storedPrompts[promptKey] : undefined;
  const e = edits[sectionId];
  if (!promptKey || !stored || !e) return;

  const missing = findMissingDeclaredVars(stored.declared_vars ?? [], e.draftSystem, e.draftUser);
  if (missing.length > 0) {
    toast.error(
      `Prompt is missing required variable${missing.length > 1 ? 's' : ''}: ` +
        missing.map((v) => `{{${v}}}`).join(', '),
    );
    return;
  }

  updateEdit(sectionId, { saving: true });
  try {
    await savePrompt.mutateAsync({
      key: promptKey,
      patch: { system_prompt: e.draftSystem, user_prompt: e.draftUser, provider: e.draftProvider },
    });
    updateEdit(sectionId, { saving: false, savedAt: Date.now() });
    toast.success(`${section?.label ?? 'Prompt'} saved`);
    setOpenAccordionId('');
  } catch (err) {
    updateEdit(sectionId, { saving: false });
    toast.error(`Save failed: ${err instanceof Error ? err.message : 'error'}`);
  }
}, [sections, storedPrompts, edits, savePrompt, updateEdit]);
```

- [ ] **Step 5: `useSeedingFlow.ts` — clean the return object**

In the returned object, remove `forceRegenerate, setForceRegenerate,`, `overrides,`, and `ensureEditState,`. Keep `storedPrompts` (now the query-derived map), `edits`, `updateEdit`, `handleSavePromptEdits`, `openAccordionId`, `setOpenAccordionId`. (Leave `sectionInputs`/`updateSectionInput` untouched.)

- [ ] **Step 6: `ConfigureStep.tsx` — consume the new shape**

In the `flow` destructure, remove `overrides` and `ensureEditState`. The remaining destructure keeps `storedPrompts, edits, updateEdit, ...`.

Change the accordion `onValueChange` to just set the open id (seeding is now an effect in the hook):
```tsx
onValueChange={(v) => setOpenAccordionId(v)}
```
(was `onValueChange={(v) => { setOpenAccordionId(v); if (v) ensureEditState(v); }}`)

Replace the `isDirty` / `status` / `ov` block:
```ts
const ov = overrides[s.id];
const isDirty = !!(stored && e && (
  e.draftUser !== stored.user_prompt ||
  e.draftSystem !== stored.system_prompt ||
  e.draftProvider !== stored.default_provider
));
const status = ov
  ? 'override'
  : (e?.savedAt && !isDirty ? 'saved' : 'default');
const Setup = s.ai?.SetupComponent;
const userPromptVars = stored ? extractVars(stored.user_prompt) : [];
```
with:
```ts
const isDirty = !!(stored && e && (
  e.draftUser !== (stored.user_prompt ?? '') ||
  e.draftSystem !== (stored.system_prompt ?? '') ||
  e.draftProvider !== stored.provider
));
const status: 'saved' | 'default' = e?.savedAt && !isDirty ? 'saved' : 'default';
const Setup = s.ai?.SetupComponent;
const userPromptVars = stored ? (stored.declared_vars ?? extractVars(stored.user_prompt ?? '')) : [];
```

Delete the "overriding for this run" pill block:
```tsx
{status === 'override' && (
  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 px-2 py-0.5 text-[10px] font-medium">
    overriding for this run
  </span>
)}
```

Delete the entire "Override toggle" block (the `<div className="flex items-center justify-between gap-4 px-5 py-5">` containing the "Override for this run only" `Label` + `Switch`).

In the footer Save button, replace the label expression:
```tsx
{e.override ? 'Use for this run' : 'Save'}
```
with:
```tsx
Save
```

- [ ] **Step 7: `ConfigureStep.tsx` — render the derived output schema**

Replace the read-only output panel body:
```tsx
<pre className="px-5 pb-6 pt-2 text-[11px] whitespace-pre-wrap text-muted-foreground font-mono leading-relaxed">
  {stored.output_structure}
</pre>
```
with:
```tsx
<pre className="px-5 pb-6 pt-2 text-[11px] whitespace-pre-wrap text-muted-foreground font-mono leading-relaxed">
  {stored.output_schema ? JSON.stringify(stored.output_schema, null, 2) : 'No output schema registered for this key.'}
</pre>
```

(If `Switch` is now unused in `ConfigureStep.tsx`, remove it from the imports; verify with tsc/build.)

- [ ] **Step 8: `SeedingModal.tsx` — remove the Force regenerate control**

In the `flow` destructure (line ~30), remove `forceRegenerate, setForceRegenerate,`.

Delete the Force-regenerate `Label`/`Switch` block:
```tsx
<Label
  htmlFor="force-regenerate"
  className="flex items-center gap-2.5 cursor-pointer select-none"
>
  <span className="text-sm font-medium">Force regenerate</span>
  <Switch
    id="force-regenerate"
    checked={forceRegenerate}
    onCheckedChange={(v) => setForceRegenerate(!!v)}
  />
</Label>
```
(Keep the wrapping `<div className="flex items-center gap-5">` and the Generate `<Button>`.) If `Label`/`Switch` are now unused in `SeedingModal.tsx`, remove them from imports; verify with tsc/build.

- [ ] **Step 9: Delete `services/aiPrompts/defaults.ts`**

```bash
git rm services/aiPrompts/defaults.ts
```
Confirm no remaining importers:
Run: `grep -rn "aiPrompts/defaults\|AI_PROMPT_DEFAULTS" --include="*.ts" --include="*.tsx" . | grep -v node_modules`
Expected: no matches.

- [ ] **Step 10: Write the behavior test**

```tsx
// components/admin/manage/SeedingModal/__tests__/useSeedingFlow.prompts.test.tsx
import { act, renderHook, waitFor } from '@testing-library/react';

jest.mock('@/hooks/useAccessToken', () => ({ useAccessToken: () => ({ accessToken: 'tok', isLoading: false, error: null }) }));

const mutateAsync = jest.fn().mockResolvedValue(undefined);
jest.mock('@/hooks/queries/useAdminPrompts', () => ({
  useAdminPromptsQuery: jest.fn(),
  useSavePromptMutation: () => ({ mutateAsync, isPending: false }),
}));

const toast = { success: jest.fn(), error: jest.fn() };
jest.mock('sonner', () => ({ toast: Object.assign(() => toast, { success: (m: string) => toast.success(m), error: (m: string) => toast.error(m) }) }));

import { useSeedingFlow } from '@/components/admin/manage/SeedingModal/useSeedingFlow';
import { useAdminPromptsQuery } from '@/hooks/queries/useAdminPrompts';

const ROW = {
  id: 'p1', key: 'nomination.why_this_matters', version: 1, is_active: true,
  system_prompt: 'sys {{podcast_name}}', user_prompt: 'why {{nominee_name}} {{podcast_name}}',
  provider: 'claude', model: null, tools: [], model_params: {}, description: null,
  output_schema: { type: 'object' }, declared_vars: ['podcast_name', 'nominee_name'],
};

const props = {
  surface: 'nomination' as const,
  context: { podcast_id: 'pod1', x_handle: '@ada' },
  onOpenChange: jest.fn(),
};

// 'why_this_matters' is the section id whose ai.promptKey is 'nomination.why_this_matters'.
const SECTION_ID = 'why_this_matters';

beforeEach(() => {
  jest.clearAllMocks();
  (useAdminPromptsQuery as jest.Mock).mockReturnValue({
    byKey: { 'nomination.why_this_matters': ROW },
    isLoading: false,
    error: null,
  });
});

it('does not expose the removed inert controls', () => {
  const { result } = renderHook(() => useSeedingFlow(props));
  expect('forceRegenerate' in result.current).toBe(false);
  expect('overrides' in result.current).toBe(false);
  expect('ensureEditState' in result.current).toBe(false);
});

it('seeds the editor draft when the section accordion opens', async () => {
  const { result } = renderHook(() => useSeedingFlow(props));
  act(() => { result.current.setOpenAccordionId(SECTION_ID); });
  await waitFor(() => expect(result.current.edits[SECTION_ID]?.draftUser).toContain('why {{nominee_name}}'));
});

it('blocks save and toasts when a declared variable is missing', async () => {
  const { result } = renderHook(() => useSeedingFlow(props));
  act(() => { result.current.setOpenAccordionId(SECTION_ID); });
  await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());
  act(() => { result.current.updateEdit(SECTION_ID, { draftUser: 'only {{nominee_name}}', draftSystem: '' }); });
  await act(async () => { await result.current.handleSavePromptEdits(SECTION_ID); });
  expect(mutateAsync).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('{{podcast_name}}'));
});

it('saves via the mutation when all declared variables are present', async () => {
  const { result } = renderHook(() => useSeedingFlow(props));
  act(() => { result.current.setOpenAccordionId(SECTION_ID); });
  await waitFor(() => expect(result.current.edits[SECTION_ID]).toBeTruthy());
  act(() => { result.current.updateEdit(SECTION_ID, { draftUser: 'edited {{nominee_name}} {{podcast_name}}', draftSystem: 'sys {{podcast_name}}' }); });
  await act(async () => { await result.current.handleSavePromptEdits(SECTION_ID); });
  expect(mutateAsync).toHaveBeenCalledWith({
    key: 'nomination.why_this_matters',
    patch: expect.objectContaining({ user_prompt: expect.stringContaining('edited') }),
  });
  await waitFor(() => expect(result.current.edits[SECTION_ID]?.savedAt).toBeTruthy());
});
```

> NOTE: confirm `SECTION_ID`/promptKey against `components/admin/manage/registry/nomination/`. If the `why_this_matters` section id or `ai.promptKey` differs, update the constants in this test to a real enabled nomination section.

- [ ] **Step 11: Run the test to verify it passes**

Run: `npx jest components/admin/manage/SeedingModal/__tests__/useSeedingFlow.prompts.test.tsx`
Expected: PASS (all four cases).

- [ ] **Step 12: Full gate**

Run: `npm run build && npx tsc --noEmit && npx jest`
Expected: build OK; tsc clean; jest = baseline **4 failed / 4 tests**, plus the new SeedingModal/service/route/client tests passing. No NEW failures.

- [ ] **Step 13: Commit**

```bash
git add -A components/admin/manage/SeedingModal/ services/aiPrompts/
git commit -m "feat(seed): wire SeedingModal prompt editor to the live admin API; remove inert controls + defaults.ts"
```

---

## Task 7: Remove the ops-runner prompt-write paths

**Files:**
- Modify: `ops-runner/src/services/prompts/db.ts` (remove `updateActivePromptRow`, `insertNextPromptVersion`)
- Modify: `ops-runner/src/services/prompts/index.ts` (remove `updatePrompt`, `createPromptVersion`)
- Delete: `ops-runner/src/services/prompts/editable.ts`
- Delete: `ops-runner/src/http/routes/prompts.ts`
- Modify: `ops-runner/src/http/server.ts` (drop the prompts route import + mount)
- Delete: `ops-runner/src/__tests__/prompts.route.test.ts`
- Modify: `ops-runner/src/__tests__/prompts.test.ts` (drop write-path cases)

**Interfaces:**
- Produces: the worker retains only the prompt READ path — `fetchActivePromptRow`, `getActivePrompt`, `assemblePrompt`, `interpolate`, and `services/prompts/types.ts`. No prompt-write surface remains.

- [ ] **Step 1: Trim `services/prompts/db.ts`**

Keep only `fetchActivePromptRow`. Remove `updateActivePromptRow`, `insertNextPromptVersion`, and the `import type { EditablePromptPatch } from "./editable";` line. Final file:

```ts
import { getSupabase } from "../supabase";
import { type AiPromptRow } from "./types";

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

(Note: `PromptNotFoundError` was only used by the removed `updateActivePromptRow`; drop it from this file's imports as above.)

- [ ] **Step 2: Trim `services/prompts/index.ts`**

Remove the `updatePrompt` and `createPromptVersion` exports, the imports of `updateActivePromptRow`/`insertNextPromptVersion` and `pickEditable`/`EditablePromptPatch`. Keep `interpolate`, `getActivePrompt`, `assemblePrompt`, and the error re-exports. Final file:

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
  if (!row.user_prompt) {
    throw new PromptNotFoundError(`ai_prompts row for ${key} has no user_prompt`);
  }
  return {
    system: row.system_prompt ? interpolate(row.system_prompt, vars) : undefined,
    user: interpolate(row.user_prompt, vars),
    provider: row.provider,
    model: row.model ?? undefined,
    params: row.model_params ?? {},
    tools: row.tools,
  };
}

export { PromptNotFoundError, PromptVarError, UnknownPromptKeyError } from "./types";
```

- [ ] **Step 3: Delete the editable module and the route**

```bash
git rm ops-runner/src/services/prompts/editable.ts ops-runner/src/http/routes/prompts.ts ops-runner/src/__tests__/prompts.route.test.ts
```

- [ ] **Step 4: Unmount the route in `http/server.ts`**

Remove the import `import promptRoutes from "./routes/prompts";` and the line that mounts it (`app.use(... promptRoutes ...)`). Locate with:
Run: `grep -n "promptRoutes" ops-runner/src/http/server.ts`
Then delete both lines.

- [ ] **Step 5: Trim `__tests__/prompts.test.ts`**

Edit `ops-runner/src/__tests__/prompts.test.ts`:
- Remove `updatePrompt,` and `createPromptVersion,` from the import on lines 4-5.
- In the `jest.mock("../services/prompts/db", ...)` factory and the subsequent import, remove `updateActivePromptRow` and `insertNextPromptVersion` (keep `fetchActivePromptRow`).
- Delete the entire `describe("updatePrompt", ...)` block and the entire `describe("createPromptVersion", ...)` block (lines 81-100).

Resulting top of file:
```ts
import {
  assemblePrompt,
  interpolate,
} from "../services/prompts";
import { PromptVarError, UnknownPromptKeyError } from "../services/prompts/types";

jest.mock("../services/prompts/db", () => ({
  fetchActivePromptRow: jest.fn(),
}));
import { fetchActivePromptRow } from "../services/prompts/db";
```

- [ ] **Step 6: Verify worker gate**

Run: `cd ops-runner && npm run typecheck && npm test`
Expected: typecheck clean; jest green (suite count drops by one — `prompts.route.test.ts` removed; `prompts.test.ts` retains interpolate + assemblePrompt cases).

- [ ] **Step 7: Commit**

```bash
git add -A ops-runner/src
git commit -m "refactor(ops-runner): remove prompt-write paths + PATCH route (superseded by Next admin API)"
```

---

## Task 8: Docs + tech debt

**Files:**
- Modify: `ops-runner/README.md`
- Modify: `CLAUDE.md`
- Modify: `docs/tech-debt.md`

**Interfaces:** none (documentation).

- [ ] **Step 1: `ops-runner/README.md`**

- Remove the AI Core endpoints row: `` - `PATCH /ai/prompts/:key` — update the active prompt row in place (the modal's editor).``
- In the "Prompts" subsection, remove the two lines describing `updatePrompt` / `createPromptVersion`:
  ```
  `updatePrompt` edits the active row in place (used by the modal);
  `createPromptVersion` branches a new active version atomically via the
  `create_ai_prompt_version` Postgres function (internal helper).
  ```
  Replace with:
  ```
  Prompt management (list / get / update) is owned by the Next admin API
  (`pages/api/v2/admin/ai-prompts/*`); the worker only reads the active row at
  generation time. There is no versioning — updates edit the active row in place.
  ```

- [ ] **Step 2: `CLAUDE.md`**

- In "Adding a new seeding section" step 3, confirm it does not reference an `output_structure` value or versioning; adjust wording if it does (the `ai_prompts` row is the active prompt; no version management needed).
- In the Phase-7 "Tech debt"/cleanup mentions and the program notes, update any reference to "superseded worker prompt-write endpoints" to note they were removed in Phase 5.
- Add one line near the Database / RPC area or the ops-runner section: prompt management lives in the Next admin API `pages/api/v2/admin/ai-prompts/*` (admin-auth, service-role; read + in-place update).

- [ ] **Step 3: `docs/tech-debt.md`**

- Mark the "Inert prompt-editor + regenerate controls in SeedingModal" item **resolved** (Phase 5), noting what remains deferred by design: versioning (in-place update only), API insert, per-run prompt-text override, and `sectionInputs` wiring (Phase-6 podcast `episode_breakdown`).
- If the Phase-7 cleanup list references the worker prompt-write endpoints / `create_ai_prompt_version` RPC, strike those (done in Phase 5).
- Add (per the new CLAUDE.md "single canonical source" SOP) a divergence note: the podcast-page **section identity** is split across separate keys for page config, seeding, and URL-query scroll-to — consolidate to one canonical section id + registry that each subsystem reads. (Provider-name duplication is already collapsed this phase via `constants/providers.ts`.)
- Add a planned follow-up (per the CLAUDE.md TanStack standard): **after Phase 6 (podcast seeding)**, revise the Phase-4 nomination-seeding data layer (`seedClient` + `useSeedingFlow` generate/save flow) to replace its SWR/imperative-fetch usage with TanStack Query, matching the prompt-editor data layer landed in this phase.

- [ ] **Step 4: Verify deployment + env need no change**

Run:
```bash
grep -n "watchPatterns" -A12 ops-runner/railway.json
git diff --stat -- .env.local.example
```
Confirm: `ops-runner` imports no NEW repo-root path (still `constants/ai_prompt_registry` + `schemas/seeding/admin-ops`, already watched) → no `railway.json` change; the admin API adds no env var → `.env.local.example` unchanged. If either assumption is wrong, update the file and note it here.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/README.md CLAUDE.md docs/tech-debt.md
git commit -m "docs(seed): Phase 5 prompt-management — README/CLAUDE/tech-debt updates"
```

---

## Final verification (whole branch)

- [ ] App: `npm run build` (OK), `npx tsc --noEmit` (clean), `npx jest` (baseline 4 failed/4 tests, no new failures).
- [ ] Worker: `cd ops-runner && npm run typecheck && npm test` (clean + green).
- [ ] Migration order: `MIGRATION_BASE=dLogos npm run migrations:check-order` (PASS).
- [ ] `grep -rn "output_structure\|AI_PROMPT_DEFAULTS\|create_ai_prompt_version\|forceRegenerate" --include="*.ts" --include="*.tsx" .` shows no live app/worker references except legacy `SeedNominationModal`/`WhyThisMattersGeneratorSection` (Phase-7) and the migration that drops them.
- [ ] Provider unification: `grep -rn '"gpt"' ops-runner/src` returns only model ids (e.g. `gpt-5`), not a provider `name`; `ProviderName` is defined once in `constants/providers.ts` and re-exported by `components/admin/manage/types.ts`.
