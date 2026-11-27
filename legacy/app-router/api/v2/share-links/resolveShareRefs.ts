// lib/urlAliases/resolveShareRefs.ts
//
// Batched ref-to-id resolution for the share-links route. A ref names a podcast
// by uuid or slug and a profile by uuid, slug or @handle. For a bare string the
// slug is tried BEFORE the handle (g176: junk rows put slug-shaped values in
// x_handle, so a handle-first lookup can resolve a real nominee's own slug to
// someone else).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { shareLinkKey } from "./shareLink";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ResolvedIds {
  podcastId: string | null;
  profileId: string | null;
}

/** `value (lowercased) -> id` for one column. Throws on a driver error. */
async function idsBy(client: SupabaseClient, table: string, column: string, values: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = Array.from(new Set(values));
  if (!unique.length) return out;
  const { data, error } = await client.from(table).select(`id, ${column}`).in(column, unique);
  if (error) throw error;
  // The select string is built from a column variable, so supabase-js cannot
  // type the row; it is `{ id, <column> }` by construction.
  for (const row of (data ?? []) as unknown as Array<Record<string, string>>) {
    if (row[column]) out.set(String(row[column]).toLowerCase(), row.id);
  }
  return out;
}

const atHandle = (v: string) => `@${v.replace(/^@/, "").toLowerCase()}`;

export async function resolveShareRefs(client: SupabaseClient, refs: ShareEntityRef[]): Promise<Map<string, ResolvedIds>> {
  const podcasts = refs.map((r) => r.podcast).filter((v): v is string => !!v);
  const profiles = refs.map((r) => r.profile).filter((v): v is string => !!v);

  const [podById, podBySlug, proById, proBySlug, proByHandle] = await Promise.all([
    idsBy(client, "podcasts", "id", podcasts.filter((v) => UUID_RE.test(v))),
    idsBy(client, "podcasts", "slug", podcasts.filter((v) => !UUID_RE.test(v))),
    idsBy(client, "profiles", "id", profiles.filter((v) => UUID_RE.test(v))),
    idsBy(client, "profiles", "slug", profiles.filter((v) => !UUID_RE.test(v) && !v.startsWith("@"))),
    idsBy(client, "profiles", "x_handle", profiles.filter((v) => !UUID_RE.test(v)).map(atHandle)),
  ]);

  const podcastId = (v?: string | null): string | null => {
    if (!v) return null;
    return (UUID_RE.test(v) ? podById : podBySlug).get(v.toLowerCase()) ?? null;
  };
  const profileId = (v?: string | null): string | null => {
    if (!v) return null;
    if (UUID_RE.test(v)) return proById.get(v.toLowerCase()) ?? null;
    if (v.startsWith("@")) return proByHandle.get(atHandle(v)) ?? null;
    return proBySlug.get(v.toLowerCase()) ?? proByHandle.get(atHandle(v)) ?? null;
  };

  const out = new Map<string, ResolvedIds>();
  for (const ref of refs) {
    const key = shareLinkKey(ref);
    if (key) out.set(key, { podcastId: podcastId(ref.podcast), profileId: profileId(ref.profile) });
  }
  return out;
}
