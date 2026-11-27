// services/nomineeProfileService.ts
//
// Profile-keyed nominee identity helpers. Plain typed queries, no DB functions —
// the only DB logic is the sync trigger from migration 20260610100003.
// All helpers run server-side with the service-role client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import type { CachedWebPerson, CreateFromWebData } from "@/services/webPeopleSearch/types";
import { getDb } from "@/db/client";
import { createPersonFromWeb } from "@/services/profiles/people";
import { toHandle } from "@/services/profiles/identity";

export interface NomineeProfile {
  id: string;
  slug: string;
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  bio: string | null;
  image_url: string | null;
  profile_type: "user" | "reserved";
  node_type: "fan" | "kol" | "org";
  x_follower_count: number | null;
}

const PROFILE_COLUMNS =
  "id, slug, first_name, last_name, x_handle, bio, image_url, profile_type, node_type, x_follower_count";

/**
 * @deprecated `resolvePerson(db, identifier)` (services/profiles, X9) replaces the four lookups here;
 * kept on supabase-js, unchanged, until their callers in other packages switch.
 *
 * Resolve a guest-URL identifier that may be a profile slug (canonical) or a
 * legacy x_handle (bare or @-prefixed). Slug wins; handle is the fallback.
 *
 * Profile slugs ALWAYS contain '-' (generator appends '-<6hex>').
 * X handles NEVER do — but resolution uses a lookup chain, not a heuristic,
 * so the caller does not need to classify the identifier.
 */
export async function resolveNomineeIdentifier(identifier: string): Promise<NomineeProfile | null> {
  if (!identifier) return null;
  const bySlug = await getProfileBySlug(identifier.toLowerCase());
  if (bySlug) return bySlug;
  return getProfileByXHandle(identifier);
}

export async function getProfileBySlug(slug: string): Promise<NomineeProfile | null> {
  if (!slug) return null;
  const sb = createBackendServiceRoleClient();
  const { data, error } = await sb
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`getProfileBySlug(${slug}): ${error.message}`);
  return (data as NomineeProfile | null) ?? null;
}

export async function getProfileByXHandle(xHandle: string): Promise<NomineeProfile | null> {
  const canonical = toHandle(xHandle);
  if (!canonical) return null;
  const sb = createBackendServiceRoleClient();
  const { data, error } = await sb
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("x_handle", canonical)
    .maybeSingle();
  if (error) throw new Error(`getProfileByXHandle(${canonical}): ${error.message}`);
  return (data as NomineeProfile | null) ?? null;
}

export async function getProfileById(id: string): Promise<NomineeProfile | null> {
  if (!id) return null;
  const sb = createBackendServiceRoleClient();
  const { data, error } = await sb
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`getProfileById(${id}): ${error.message}`);
  return (data as NomineeProfile | null) ?? null;
}

// ── PR 3: web-search create bridge ───────────────────────────────────────────

export interface CreateFromWebInput {
  person: CachedWebPerson;
  provenance: { query: string; provider: string };
  force?: boolean;
}

/**
 * @deprecated `createPersonFromWeb(db, input)` (services/profiles), with the search indexing as the
 * caller's effect. Kept, with its indexing, for the callers not yet switched (webPeopleSearch/mint.ts,
 * the product speakers route).
 */
export async function createProfileFromWebPerson(input: CreateFromWebInput): Promise<CreateFromWebData> {
  const result = await createPersonFromWeb(await getDb(), input);
  if (result.created && result.profile) {
    try {
      const [{ getElasticsearchClient }, { indexSpeaker }] = await Promise.all([
        import("@/services/elasticsearchClient"),
        import("@/services/elasticsearchService"),
      ]);
      await indexSpeaker(await getElasticsearchClient(), result.profile as never);
    } catch (e) {
      console.error("web-person ES index failed (non-fatal):", e);
    }
  }
  return result;
}
