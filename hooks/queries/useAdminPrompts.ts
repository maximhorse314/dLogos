// The admin prompt editor's data, through the Admin Hub's Server Actions (`promptClient`) and the
// hub's read cache (no client data library, CLAUDE.md §3 rule 8). Shared by the hub's Seed and
// Manage sections and the offline /admin's modals.
import { useState } from "react";
import { getFEAccessToken } from "@/utils/auth";
import { peekResource, setResource, useResourceState } from "@/components/admin/hub/data/hubResource";
import { fetchActivePrompts, savePromptEdits } from "@/components/admin/seeding/promptClient";
import type { AdminPromptRow, PromptUpdateInput } from "@/services/seeding/types";

const KEY = "hub:prompts";
const load = async () => fetchActivePrompts(await getFEAccessToken());

/** The active prompts indexed by key (the editor keeps its own draft state separately). */
export function useAdminPromptsQuery() {
  const { data, error, isLoading } = useResourceState(KEY, load);
  const byKey: Record<string, AdminPromptRow> = {};
  for (const row of data ?? []) byKey[row.key] = row;
  return { byKey, isLoading, error: (error as Error | undefined) ?? null };
}

/** Saves one prompt; the server's canonical row replaces the cached one. */
export function useSavePromptMutation() {
  const [saving, setSaving] = useState(0);
  const mutateAsync = async ({ key, patch }: { key: string; patch: PromptUpdateInput }): Promise<AdminPromptRow> => {
    setSaving((n) => n + 1);
    try {
      const row = await savePromptEdits(key, patch, await getFEAccessToken());
      const list = await peekResource<AdminPromptRow[]>(KEY);
      if (list) setResource(KEY, list.some((p) => p.key === row.key) ? list.map((p) => (p.key === row.key ? row : p)) : [...list, row]);
      return row;
    } finally {
      setSaving((n) => n - 1);
    }
  };
  return { mutateAsync, isPending: saving > 0 };
}
