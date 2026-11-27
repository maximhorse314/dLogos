import { inArray, or } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcasts, profiles } from "@/db/schema";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { shareLinkFromAlias, shareLinkKey, type ShareLink } from "@/lib/urlAliases/shareLink";
import { entityKey, findSharedAliases, type AliasEntity } from "./aliases";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `value (lowercased id or slug)` → id, for the podcasts or profiles a set of refs names. */
async function idsOf(db: Db, table: typeof podcasts | typeof profiles, values: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = Array.from(new Set(values.map((v) => v.trim().toLowerCase()).filter(Boolean)));
  if (!unique.length) return out;
  const ids = unique.filter((v) => UUID_RE.test(v));
  const slugs = unique.filter((v) => !UUID_RE.test(v));
  const rows = await db
    .select({ id: table.id, slug: table.slug })
    .from(table)
    .where(or(ids.length ? inArray(table.id, ids) : undefined, slugs.length ? inArray(table.slug, slugs) : undefined));
  for (const row of rows) {
    out.set(row.id.toLowerCase(), row.id);
    if (row.slug) out.set(row.slug.toLowerCase(), row.id);
  }
  return out;
}

/**
 * The share link (`/d/<alias>`) of each page, keyed by `shareLinkKey(ref)`: null for a page with
 * none (or none that exists). A ref names a podcast and a person by id or slug, never an X handle.
 * Public: the answer is a public URL and share buttons render for anonymous visitors.
 */
export async function getShareLinks(db: Db, { refs, origin }: { refs: ShareEntityRef[]; origin: string }): Promise<Record<string, ShareLink | null>> {
  const [podcastIds, profileIds] = await Promise.all([
    idsOf(db, podcasts, refs.map((r) => r.podcast ?? "")),
    idsOf(db, profiles, refs.map((r) => r.profile ?? "")),
  ]);
  const idOf = (map: Map<string, string>, v?: string | null) => (v ? (map.get(v.trim().toLowerCase()) ?? null) : null);
  const entities = new Map<string, AliasEntity | null>();
  for (const ref of refs) {
    const key = shareLinkKey(ref);
    if (!key) continue;
    const podcastId = ref.kind === "speaker" ? null : idOf(podcastIds, ref.podcast);
    const profileId = ref.kind === "podcast" ? null : idOf(profileIds, ref.profile);
    const complete = (ref.kind === "speaker" || podcastId) && (ref.kind === "podcast" || profileId);
    entities.set(key, complete ? { kind: ref.kind, podcastId, profileId } : null);
  }
  const aliases = await findSharedAliases(db, Array.from(entities.values()).filter((e): e is AliasEntity => e !== null));
  const links: Record<string, ShareLink | null> = {};
  entities.forEach((entity, key) => {
    const alias = entity ? aliases.get(entityKey(entity)) : undefined;
    links[key] = alias ? shareLinkFromAlias(alias, origin) : null;
  });
  return links;
}
