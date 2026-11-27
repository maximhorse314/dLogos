// constants/seedTools.ts
//
// Registry of the LLM tools the admin can toggle per seed prompt. ONE canonical
// id + user-facing label per tool, regardless of provider terminology. The
// canonical marker persisted on ai_prompts.tools is `{ type: <id> }[]`; the
// worker's per-provider adapters translate those markers (Anthropic web_search,
// grok x.ai search, …). Adding a tool = a registry entry here, never an inline
// literal.

import type { ProviderName } from "@/constants/providers";

export type SeedToolId = "web_search" | "x_search";

export interface SeedToolDef {
  id: SeedToolId;
  /** Consistent user-facing label (providers may name it differently). */
  label: string;
  description: string;
  /** Providers whose adapter actually applies this tool. */
  providers: ProviderName[];
}

// Order here is the canonical display + serialization order.
export const SEED_TOOLS: SeedToolDef[] = [
  {
    id: "web_search",
    // claude → the dated web_search server tool; grok → the x.ai Agent Tools API;
    // google → Google Search grounding. openai/deepseek adapters drop the marker.
    label: "Web search",
    description: "Let the model look up current information on the web.",
    providers: ["claude", "grok", "google"],
  },
  {
    id: "x_search",
    label: "X search",
    description: "Let the model search X (Twitter) posts.",
    providers: ["grok"],
  },
];

const VALID_IDS = new Set<SeedToolId>(SEED_TOOLS.map((t) => t.id));

/** Tools that the given provider's adapter actually supports. */
export function toolsForProvider(provider: ProviderName): SeedToolDef[] {
  return SEED_TOOLS.filter((t) => t.providers.includes(provider));
}

/** Canonical `{type}[]` markers → ordered tool-id list (ignores unknown markers). */
export function toolIdsFromMarkers(raw: unknown): SeedToolId[] {
  if (!Array.isArray(raw)) return [];
  const present = new Set<SeedToolId>();
  for (const m of raw) {
    const type = (m as { type?: unknown })?.type;
    if (typeof type === "string" && VALID_IDS.has(type as SeedToolId)) present.add(type as SeedToolId);
  }
  // Emit in canonical order.
  return SEED_TOOLS.map((t) => t.id).filter((id) => present.has(id));
}

/** Tool-id list → canonical `{type}[]` markers (in canonical order). */
export function markersFromToolIds(ids: SeedToolId[]): { type: SeedToolId }[] {
  const set = new Set(ids);
  return SEED_TOOLS.map((t) => t.id)
    .filter((id) => set.has(id))
    .map((id) => ({ type: id }));
}

/** Order-independent equality for two tool-id lists. */
export function sameToolIds(a: SeedToolId[], b: SeedToolId[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}
