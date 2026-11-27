import { and, eq } from "drizzle-orm";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { Db } from "@/db/client";
import { aiPrompts } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { promptRegistry, isPromptKey } from "@/constants/ai_prompt_registry";
import { providerOrDefault, DEFAULT_PROVIDER } from "@/constants/providers";
import { ANY_PODCAST, requireHubRole, type HubActor } from "@/services/admin/actor";
import type { AdminPromptRow, PromptUpdateInput } from "./types";

/**
 * THE PROMPT EDITOR'S DATA (`ai_prompts`): list the active prompts, read one, save one. No
 * versioning: a save edits the key's active row in place, or creates it (version 1, active) when
 * the key never had one, so an admin can author a prompt for a registry key whose row was never
 * seeded. Rows come back augmented with the registry's output schema and declared variables.
 * Reading the list is open to any hub caller (a manager reads the prompts their seeding runs on,
 * checked here); reading one and saving are dLogos-admin only (`guard` `auth: "admin"`: a save
 * changes the prompt for every podcast).
 */

type PromptRecord = typeof aiPrompts.$inferSelect;

// Drop the JSON-Schema envelope noise so the editor shows a clean shape.
function stripEnvelope(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== "object") return {};
  const { $schema: _schema, ...rest } = schema as Record<string, unknown>;
  return rest;
}

function augment(row: PromptRecord): AdminPromptRow {
  const entry = isPromptKey(row.key) ? promptRegistry[row.key] : null;
  return {
    id: row.id,
    key: row.key,
    version: row.version,
    is_active: row.isActive,
    system_prompt: row.systemPrompt ?? null,
    user_prompt: row.userPrompt ?? null,
    // Blank provider → DEFAULT_PROVIDER, matching what ops-runner's resolveProviderName routes
    // the generation to; an unknown non-blank name still needs something selectable.
    provider: providerOrDefault(row.provider) ?? DEFAULT_PROVIDER,
    model: row.model ?? null,
    tools: row.tools ?? [],
    model_params: (row.modelParams as Record<string, unknown> | null) ?? {},
    description: row.description ?? null,
    output_schema: entry ? stripEnvelope(zodToJsonSchema(entry.outputSchema)) : null,
    declared_vars: entry ? entry.declaredVars : null,
  };
}

/** The patch as columns (only the fields the admin sent). */
function columns(patch: PromptUpdateInput): Partial<typeof aiPrompts.$inferInsert> {
  const out: Partial<typeof aiPrompts.$inferInsert> = {};
  if (patch.system_prompt !== undefined) out.systemPrompt = patch.system_prompt;
  if (patch.user_prompt !== undefined) out.userPrompt = patch.user_prompt;
  if (patch.provider !== undefined) out.provider = patch.provider;
  if (patch.model !== undefined) out.model = patch.model;
  if (patch.model_params !== undefined) out.modelParams = patch.model_params;
  if (patch.tools !== undefined) out.tools = patch.tools;
  if (patch.description !== undefined) out.description = patch.description;
  return out;
}

export async function listPrompts(db: Db, input: { actor: HubActor }): Promise<AdminPromptRow[]> {
  await requireHubRole(db, { actor: input.actor, podcastId: ANY_PODCAST });
  const rows = await db.select().from(aiPrompts).where(eq(aiPrompts.isActive, true));
  return rows.map(augment);
}

/** The key's active prompt; `not_found` when it has none. */
export async function getPrompt(db: Db, input: { key: string }): Promise<AdminPromptRow> {
  const [row] = await db.select().from(aiPrompts).where(and(eq(aiPrompts.key, input.key), eq(aiPrompts.isActive, true))).limit(1);
  if (!row) throw new AppError("not_found", { details: { key: input.key } });
  return augment(row);
}

/** Upsert: edits the key's active row in place, or creates it (version 1, active) when it has none. */
export async function savePrompt(db: Db, input: { key: string; patch: PromptUpdateInput }): Promise<AdminPromptRow> {
  const set = columns(input.patch);
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(aiPrompts)
      .set({ ...set, updatedAt: new Date().toISOString() })
      .where(and(eq(aiPrompts.key, input.key), eq(aiPrompts.isActive, true)))
      .returning();
    if (updated) return augment(updated);
    const [inserted] = await tx
      .insert(aiPrompts)
      .values({ key: input.key, version: 1, isActive: true, modelParams: {}, tools: [], provider: DEFAULT_PROVIDER, ...set })
      .returning();
    return augment(inserted);
  });
}
