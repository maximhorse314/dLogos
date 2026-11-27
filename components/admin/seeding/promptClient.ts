// Browser client for the admin prompt editor, over the Admin Hub's Server Actions
// (app/_shared/admin/seedingActions.ts, over services/seeding). Same envelope as
// seedClient.ts. Never talks to the worker.

import type { AdminPromptRow, PromptUpdateInput } from "@/services/seeding/types";
import { adminPromptsAction, saveAdminPromptAction } from "@/app/_shared/admin/seedingActions";

type Envelope<T> = { success?: boolean; data?: T | null; message?: string; error?: string | null };

async function unwrap<T>(call: Promise<Envelope<T>>): Promise<T> {
  const json = await call;
  if (!json?.success) throw new Error(json?.message ?? (json?.error || "request_failed"));
  return json.data as T;
}

export function fetchActivePrompts(accessToken: string): Promise<AdminPromptRow[]> {
  return unwrap(adminPromptsAction(accessToken));
}

export function savePromptEdits(
  key: string,
  patch: PromptUpdateInput,
  accessToken: string,
): Promise<AdminPromptRow> {
  return unwrap(saveAdminPromptAction(accessToken, key, patch));
}
