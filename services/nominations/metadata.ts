import { and, eq, sql } from "drizzle-orm";
import { podcastNominationMetadata as meta } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationMetadataPatch } from "@/schemas/nominationPage";
import { requirePageEditor } from "./access";
import type { NominationMetadata, NominationSubject, PageEditor } from "./types";

const COLUMNS = {
  id: meta.id,
  whyThisMatters: meta.whyThisMatters,
  hook: meta.hook,
  customTitle: meta.customTitle,
  sources: meta.sources,
  tags: meta.tags,
  nominationStatus: meta.nominationStatus,
  statusUrl: meta.statusUrl,
  statusNote: meta.statusNote,
  pageConfig: meta.pageConfig,
  createdAt: meta.createdAt,
  updatedAt: meta.updatedAt,
};

interface Row {
  id: string;
  whyThisMatters: string | null;
  hook: string | null;
  customTitle: string | null;
  sources: unknown;
  tags: string[] | null;
  nominationStatus: string | null;
  statusUrl: string | null;
  statusNote: string | null;
  pageConfig: unknown;
  createdAt: string | null;
  updatedAt: string | null;
}

function toMetadata(pair: NominationSubject, row: Row | null): NominationMetadata {
  return {
    id: row?.id ?? "",
    podcast_id: pair.podcastId,
    nominee_profile_id: pair.nomineeProfileId,
    why_this_matters: row?.whyThisMatters ?? null,
    hook: row?.hook ?? null,
    custom_title: row?.customTitle || null,
    sources: Array.isArray(row?.sources) ? (row.sources as NominationMetadata["sources"]) : [],
    tags: (row?.tags ?? []).filter(Boolean),
    nomination_status: row?.nominationStatus || "accepted",
    status_url: row?.statusUrl || null,
    status_note: row?.statusNote || null,
    page_config: (row?.pageConfig as NominationMetadata["page_config"]) ?? null,
    created_at: row?.createdAt ?? null,
    updated_at: row?.updatedAt ?? null,
  };
}

/**
 * A nomination page's details (why it matters, the hook, the title, sources, status, tags, page
 * config); the defaults when none were written.
 */
export async function getNominationMetadata(db: Db, input: { pair: NominationSubject }): Promise<NominationMetadata> {
  const [row] = await db
    .select(COLUMNS)
    .from(meta)
    .where(and(eq(meta.podcastId, input.pair.podcastId), eq(meta.nomineeProfileId, input.pair.nomineeProfileId)))
    .limit(1);
  return toMetadata(input.pair, row ?? null);
}

const trimmed = (value: string | null | undefined) => (value === undefined ? undefined : value?.trim() || null);

/**
 * Change a nomination page's details (an admin, through the hub). Only the fields in `patch`
 * change; a blank string clears one. Keyed on the pair's ids (the handle column is the sync
 * trigger's), so an X-less nominee's page is editable too. Tags are the seeding pipeline's.
 */
export async function updateNominationMetadata(
  db: Db,
  input: { pair: NominationSubject; patch: NominationMetadataPatch; actor: PageEditor },
): Promise<NominationMetadata> {
  await requirePageEditor(db, input.actor, input.pair.podcastId);
  const { patch } = input;
  const fields = Object.fromEntries(
    Object.entries({
      whyThisMatters: trimmed(patch.why_this_matters),
      hook: trimmed(patch.hook),
      customTitle: trimmed(patch.custom_title),
      sources: patch.sources,
      nominationStatus: patch.nomination_status,
      statusUrl: trimmed(patch.status_url),
      statusNote: trimmed(patch.status_note),
      pageConfig: patch.page_config,
    }).filter(([, value]) => value !== undefined),
  );
  const [row] = await db
    .insert(meta)
    .values({ podcastId: input.pair.podcastId, nomineeProfileId: input.pair.nomineeProfileId, ...fields })
    .onConflictDoUpdate({ target: [meta.podcastId, meta.nomineeProfileId], set: { ...fields, updatedAt: sql`now()` } })
    .returning(COLUMNS);
  return toMetadata(input.pair, (row as Row | undefined) ?? null);
}
