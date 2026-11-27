import type { Binding, ShareCardTemplate } from "./types";
import { BUCKET_NAME, THUMB_PATH_PREFIX } from "./constants";

interface DbRow {
  id: string;
  name: string;
  description: string | null;
  html: string;
  bindings: Binding[];
  thumbnail_path: string | null;
  needs_podcast: boolean;
  needs_guest: boolean;
  is_public: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

/** Public URL for a stored thumbnail path. Exported so the Admin Hub's card
 *  gallery resolves thumbnails the same way the share-card admin does. */
export function resolveThumbnailUrl(path: string | null): string | null {
  if (!path) return null;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return null;
  return `${supabaseUrl}/storage/v1/object/public/${BUCKET_NAME}/${path}`;
}

export function rowToTemplate(row: DbRow): ShareCardTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    html: row.html,
    bindings: row.bindings,
    thumbnailUrl: resolveThumbnailUrl(row.thumbnail_path),
    needsPodcast: row.needs_podcast,
    needsGuest: row.needs_guest,
    isPublic: row.is_public,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}

export type TemplateCreateInput = {
  name: string;
  description: string | null;
  html: string;
  bindings: Binding[];
  needsPodcast: boolean;
  needsGuest: boolean;
  isPublic: boolean;
};

export function templateToRow(input: TemplateCreateInput): Record<string, unknown> {
  return {
    name: input.name,
    description: input.description,
    html: input.html,
    bindings: input.bindings,
    needs_podcast: input.needsPodcast,
    needs_guest: input.needsGuest,
    is_public: input.isPublic,
  };
}
