// utils/seedNomination/context.ts
//
// Loads everything the prompts need for variable substitution: podcast,
// nominee profile, host profile(s). One call per seed request.

import type { SupabaseClient } from "@supabase/supabase-js";

export type NominationContext = {
  podcast: {
    id: string;
    name: string;
    slug: string | null;
    description: string | null;
    categories: string[] | null;
  };
  nominee: {
    xHandle: string;
    displayName: string; // best-guess name for prompt substitution
    bio: string | null;
  };
  hosts: Array<{
    xHandle: string | null;
    displayName: string;
  }>;
};

export async function buildNominationContext(args: {
  supabase: SupabaseClient;
  podcastId: string;
  normalizedXHandle: string;
}): Promise<NominationContext> {
  const { supabase, podcastId, normalizedXHandle } = args;

  const { data: podcast, error: podcastErr } = await supabase
    .from("podcasts")
    .select("id, name, slug, description, categories")
    .eq("id", podcastId)
    .single();
  if (podcastErr || !podcast) {
    throw new Error(`[context] podcast ${podcastId} not found: ${podcastErr?.message}`);
  }

  const { data: nomineeProfile } = await supabase
    .from("profiles")
    .select("first_name, last_name, username, bio")
    .eq("x_handle", normalizedXHandle)
    .maybeSingle();

  const nomineeDisplayName =
    [nomineeProfile?.first_name, nomineeProfile?.last_name]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    nomineeProfile?.username ||
    normalizedXHandle.replace(/^@/, "");

  // Hosts: the podcasts table may or may not expose host profile IDs. If your
  // schema has a podcast_hosts join table, query it here. For now, expose
  // podcast.name as the only reliable host-ish identifier; prompt bodies are
  // written to accept a missing host name gracefully.
  const hosts: NominationContext["hosts"] = [];

  return {
    podcast: {
      id: podcast.id,
      name: podcast.name,
      slug: podcast.slug ?? null,
      description: podcast.description ?? null,
      categories: podcast.categories ?? null,
    },
    nominee: {
      xHandle: normalizedXHandle,
      displayName: nomineeDisplayName,
      bio: nomineeProfile?.bio ?? null,
    },
    hosts,
  };
}

/**
 * Substitute {{var}} placeholders in a string.
 */
export function fillPromptTemplate(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}
