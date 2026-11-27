// Helpers for the "Copy prompt" / "Paste from AI" workflow shared by the
// SeedingModal review step and the ManageModal. An admin copies a section's
// prompt (variables filled from the modal context — same context step 1 edits
// against), pastes it into an external AI (ChatGPT/Claude), then pastes the
// JSON output back; we parse it into review rows. The admin always verifies and
// saves manually, so client-side variable hydration is acceptable here (no
// server round-trip / no profile fetch).

import { zodToJsonSchema } from 'zod-to-json-schema';
import type { ModalContext } from '@/components/admin/manage/types';
import { getAdapter, markAiSeeded } from '@/components/admin/sections/sectionAdapters';
import { promptRegistry, isPromptKey } from '@/constants/ai_prompt_registry';
import { formatCategorySlugRegistryForPrompt } from '@/constants/categories';

// Build a snake_case variable map (matching ai_prompts `declared_vars` and the
// `{{token}}` placeholders) from the modal context the modal already holds.
// Only includes values we actually have; a token with no value is left intact by
// fillTemplate so the admin can see what's unresolved.
export function buildPromptVars(ctx: ModalContext): Record<string, string> {
  const vars: Record<string, string> = {
    podcast_name: ctx.podcast_name ?? '',
    nominee_name: ctx.nominee_name ?? '',
    x_handle: typeof ctx.x_handle === 'string' ? ctx.x_handle.replace(/^@/, '') : '',
    // Podcast `categories` prompt token — the canonical slug (Label) taxonomy.
    // Constant, no context needed; harmless for sections that don't use it.
    category_registry: formatCategorySlugRegistryForPrompt(),
  };
  if (ctx.podcast_description != null && ctx.podcast_description !== '') {
    vars.podcast_description = ctx.podcast_description;
  }
  return vars;
}

// Replace {{token}} placeholders with values. A token with no (non-empty) value
// is left as-is, so the copied prompt visibly flags anything unresolved rather
// than silently blanking it.
export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => {
    const v = vars[name];
    return v != null && v !== '' ? v : match;
  });
}

export interface StoredPromptLike {
  system_prompt?: string | null;
  user_prompt?: string | null;
  output_schema?: Record<string, unknown> | null;
}

// The exact JSON Schema the section's output must match. Derived from the prompt
// registry's zod schema (the SAME one ops-runner validates against), so the copied
// prompt tells the external LLM the precise keys/shape. Falls back to a stored
// JSON schema if the key isn't in the registry. Without this the model invents
// keys (e.g. `explanation` instead of `why_this_matters`, or `{topics:[…]}`
// instead of `{items:[…]}`) and the paste-back fails to map.
function resolveOutputSchema(
  promptKey: string | undefined,
  stored: StoredPromptLike,
): unknown | null {
  if (promptKey && isPromptKey(promptKey)) {
    try {
      return zodToJsonSchema(promptRegistry[promptKey].outputSchema);
    } catch {
      /* fall through */
    }
  }
  return stored.output_schema ?? null;
}

// Assemble a single copy-pasteable prompt (system + task + exact output schema),
// variables filled.
export function formatPromptForClipboard(
  stored: StoredPromptLike,
  ctx: ModalContext,
  promptKey?: string,
  // Vars the CLIENT can't derive from context alone (DB-sourced, e.g.
  // candidate_podcasts) — fetched by the caller and merged over the context vars.
  extraVars?: Record<string, string>,
): string {
  const vars = { ...buildPromptVars(ctx), ...(extraVars ?? {}) };
  const system = fillTemplate(stored.system_prompt ?? '', vars).trim();
  const user = fillTemplate(stored.user_prompt ?? '', vars).trim();
  const parts: string[] = [];
  if (system) parts.push(`## System\n${system}`);
  if (user) parts.push(`## Task\n${user}`);
  const schema = resolveOutputSchema(promptKey, stored);
  if (schema) {
    parts.push(
      `## Output format\nRespond with ONLY a JSON value matching this JSON Schema ` +
        `(no prose, no code fences):\n${JSON.stringify(schema, null, 2)}`,
    );
  }
  return parts.join('\n\n');
}

// Extract the first balanced JSON object/array from arbitrary text. String-aware:
// braces/brackets inside JSON string values are ignored, so prose around the JSON
// (or a ```json fence) doesn't break parsing.
export function extractJson(text: string): string | null {
  const start = text.search(/[[{]/);
  if (start === -1) return null;
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

export type ParseResult =
  | { ok: true; rows: unknown[] }
  | { ok: false; error: string };

// Parse pasted LLM output into review rows for a section, reusing the section's
// existing resultToRows adapter (the same mapping a real generation uses). Pasted
// content IS AI output, so the rows are marked AI-seeded (`_tempId`) — identical to
// a real generation — so the shared RowListEditor renders them in the gold "AI
// drafted" group, not the purple "New (unsaved)" / manually-added one. (For nested
// single-item sections the adapter's resultToRows already stamps the sub-rows;
// markAiSeeded stamps the flat/top-level rows, skipping any that already have an id.)
export function parseLLMOutput(sectionId: string, text: string): ParseResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: 'Paste the LLM output first.' };
  const json = extractJson(trimmed);
  if (!json) return { ok: false, error: 'No JSON found in the pasted text.' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: "That doesn't look like valid JSON — copy the model's raw JSON output." };
  }
  let rows: unknown[];
  try {
    rows = markAiSeeded(getAdapter(sectionId).resultToRows(parsed));
  } catch {
    return { ok: false, error: "Couldn't map that JSON to this section." };
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: 'No items found in the pasted output for this section.' };
  }
  return { ok: true, rows };
}
