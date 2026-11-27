// constants/seedSectionRegistry.ts
// Bridges a section_id to its prompt (generation) and its writes (saving:
// `buildWriteOps` turns the review UI's edit queue into WriteOps for ops-runner).
// Keyed by section_id today; see docs/tech-debt.md — once section_id == prompt_key
// this registry collapses.

import { PodcastSocialLinkSchema } from "@/schemas/seeding";
import type { PromptKey } from "@/constants/ai_prompt_registry";
import type { OpsQueue } from "@/utils/admin/saveTargets/opsQueue";
import type { WriteOp } from "@/services/opsRunner/client";
import { cleanSources, profileSocialLinkWriteSchema } from "@/schemas/admin-ops";
import { filterToValidCategorySlugs, sanitizeTopicTaxonomy } from "@/constants/categories";
import { filterToValidTags, TAXONOMY_CAPS } from "@/constants/taxonomy";
import { MAX_FEATURED_EPISODES_PER_PODCAST } from "@/constants/featuredEpisodes";
import { FeaturedEpisodeRowSchema, type FeaturedBreakdownRow } from "@/schemas/featuredEpisode";
import { AppError } from "@/lib/errors";

export interface SeedWriteCtx {
  /** Podcast/nomination surfaces — the podcasts row / nominee key. Absent for speaker. */
  podcast_id?: string;
  /** Speaker surface — the profiles row id (bio/socials UPDATE match). On the
   *  NOMINATION surface this is the nominee's profiles row id: the canonical
   *  nominee identity (see `nomineeIdentity`). */
  profile_id?: string;
  /** Nominee/speaker handle ("@lower"); "" when not applicable — including an
   *  X-less nominee, which has no handle at all. Never an identity key; use
   *  `nomineeIdentity`. */
  x_handle: string;
  attribution_id: string;
}

/** Minimal shape the identity helpers need — satisfied by both `SeedWriteCtx`
 *  and `SaveContext` (services/admin/runSaveJob.ts). */
type NomineeCtx = { profile_id?: string; x_handle: string };

/**
 * The nominee identity to write on a nomination-content row, plus the upsert
 * conflict column that matches it. Returned together because the two MUST agree
 * — choosing them independently at each call site is how you get an upsert whose
 * conflict target doesn't match the columns it wrote.
 *
 * Prefers `nominee_profile_id`: it is the real identity, and the only one that
 * works for an X-less nominee. Their `x_handle` is NULL, and Postgres treats
 * NULLs as distinct, so an `ON CONFLICT (podcast_id, x_handle)` upsert can never
 * match their row — it would attempt a duplicate insert. Falls back to the handle
 * for the legacy "handle with no profiles row" nominee, where `profile_id` is
 * absent (`ResolvedNominee.id` is nullable, so we can't demand it).
 *
 * Never sends BOTH: the `tg_sync_content_nominee_profile` trigger derives the
 * handle from the profile, and supplying both forces its "they must agree"
 * branch, turning a stale cached handle into a hard write failure.
 */
export function nomineeIdentity(ctx: NomineeCtx): {
  fields: Record<string, string>;
  conflictColumn: "nominee_profile_id" | "x_handle";
} {
  return ctx.profile_id
    ? { fields: { nominee_profile_id: ctx.profile_id }, conflictColumn: "nominee_profile_id" }
    : { fields: { x_handle: ctx.x_handle }, conflictColumn: "x_handle" };
}

/**
 * `nomineeIdentity` for the `topics` table, whose columns are named
 * `speaker_profile_id` / `speaker_x_handle` and are kept in sync by
 * `tg_sync_topic_speaker_profile`. Same preference and rationale.
 */
export function topicSpeakerIdentity(ctx: NomineeCtx): Record<string, string> {
  return ctx.profile_id
    ? { speaker_profile_id: ctx.profile_id }
    : { speaker_x_handle: ctx.x_handle };
}

export interface SeedSection {
  /**
   * The generation prompt key. OPTIONAL: manage-only sections (e.g. the podcast
   * `page_layout` card) have no AI generation — they only load + save. The
   * generate route rejects a section without a promptKey.
   */
  promptKey?: PromptKey;
  table: string;
  action: "insert" | "upsert" | "update";
  /**
   * Which page surface this section belongs to. Drives whether the save/generate
   * routes require a nominee `x_handle` in the context: nomination sections write
   * rows keyed by (podcast_id, x_handle); podcast sections write a single
   * podcasts row keyed by id and need no nominee; speaker sections write a single
   * profiles row keyed by profile_id (bio/socials) or podcast_embedded_media
   * keyed by the speaker's x_handle ("What People Are Saying").
   */
  scope: "podcast" | "nomination" | "speaker";
  /**
   * True when this section's `buildWriteOps` writes (any part of) the single
   * `podcasts.page_config` JSONB column — via a `merge` op, possibly alongside a
   * column `update`. Several sections (layout card, similar_pods)
   * share that one column, so on save the client BUNDLES every section
   * with this flag into ONE ops-runner job (whose ops run sequentially) — that is
   * what makes the worker's read-modify-write `merge` race-free and lets us avoid
   * a DB-side atomic-merge RPC. See useSectionSaves + runPageConfigBundleSaveJob,
   * and docs/tech-debt.md "page_config cleanup".
   */
  writesPageConfig?: boolean;
  /**
   * Server-side: turn an OpsQueue (inserts/updates/deletes produced by the
   * review UI) into WriteOp[] ready to submit to ops-runner. Attribution and
   * constant columns are ALWAYS stamped from `ctx` — never from queue rows.
   *
   * Allowed actions per table (from Task 1 WRITE_TABLE_POLICY):
   *   topics                    → insert, delete          (no update)
   *   nomination_catalysts      → insert, upsert, delete  (no update)
   *   podcast_nomination_metadata → upsert, update        (no insert, no delete)
   *   podcast_embedded_media    → insert, update, delete
   *   nomination_updates        → insert, update, delete
   */
  buildWriteOps: (queue: OpsQueue<Record<string, unknown>>, ctx: SeedWriteCtx) => WriteOp[];
}

/** Chunk an array into sub-arrays of at most `n` items. */
const chunk = <T,>(a: T[], n = 50): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
};

// X posts and YouTube clips render as media embeds; everything else is a link
// card. Conservative default on parse failure. (Ported from the legacy seeder.)
function inferAssetTypeFromUrl(url: string): "media" | "link" {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("x.com") || host.includes("twitter.com")) return "media";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "media";
    return "link";
  } catch {
    return "link";
  }
}

export const SEED_SECTIONS: Record<string, SeedSection> = {
  why_this_matters: {
    promptKey: "nomination.why_this_matters",
    scope: "nomination",
    table: "podcast_nomination_metadata",
    action: "upsert",
    // why_this_matters is a single-item section keyed by (podcast_id, nominee).
    // The loaded row carries NO `id` (loadRows returns just the content), so we
    // can't update-by-id — we UPSERT on the nominee-identity conflict key (the
    // same key page_config upserts on; see nomineeIdentity). The changed single
    // row arrives in queue.updates (see useManageDrafts' singleItem handling);
    // inserts is also accepted for robustness. Both map to the same idempotent
    // upsert.
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const rows = [...queue.updates, ...queue.inserts];
      if (rows.length === 0) return [];
      // Single-row section: the last edited copy wins.
      const r = rows[rows.length - 1] as { why_this_matters?: string; sources?: unknown };
      const identity = nomineeIdentity(ctx);
      return [
        {
          table: "podcast_nomination_metadata",
          action: "upsert",
          rows: [
            {
              podcast_id: ctx.podcast_id,
              ...identity.fields,
              why_this_matters: r.why_this_matters ?? null,
              sources: cleanSources(r.sources),
            },
          ],
          onConflict: `podcast_id,${identity.conflictColumn}`,
        },
      ];
    },
  },
  nomination_tags: {
    promptKey: "nomination.tags",
    scope: "nomination",
    table: "podcast_nomination_metadata",
    action: "upsert",
    // Same single-row upsert shape as why_this_matters (the sibling section on this
    // table): no `id` is loaded, so the write keys on the nominee-identity conflict
    // column. Deliberately writes ONLY `tags` — a nomination has no categories column.
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const rows = [...queue.updates, ...queue.inserts];
      if (rows.length === 0) return [];
      const r = rows[rows.length - 1] as { tags?: unknown };
      const identity = nomineeIdentity(ctx);
      return [
        {
          table: "podcast_nomination_metadata",
          action: "upsert",
          rows: [
            {
              podcast_id: ctx.podcast_id,
              ...identity.fields,
              tags: filterToValidTags(Array.isArray(r.tags) ? r.tags : [], TAXONOMY_CAPS.nomination.maxTags),
            },
          ],
          onConflict: `podcast_id,${identity.conflictColumn}`,
        },
      ];
    },
  },
  topics_questions: {
    promptKey: "nomination.topics_questions",
    scope: "nomination",
    table: "topics",
    action: "insert",
    // Allowed: insert, update, delete. Topics ARE edited in review (type / title /
    // description), so edits must persist — ignoring queue.updates silently
    // dropped them and the rows reverted on reload.
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const ops: WriteOp[] = [];
      // inserts → map to columns, stamp attribution
      const rows = queue.inserts
        .map((r) => ({
          type: (r as { type?: string }).type,
          title: (r as { title?: string }).title,
          description: (r as { description?: string }).description ?? null,
          podcast_id: ctx.podcast_id,
          ...topicSpeakerIdentity(ctx),
          creator_id: ctx.attribution_id, // always from ctx, never from row
          source: "ai",
          is_featured: (r as { is_featured?: boolean }).is_featured ?? false,
          ...sanitizeTopicTaxonomy(r as { categories?: unknown; tags?: unknown }),
        }))
        .filter((r) => (r.title ?? "").toString().trim().length > 0);
      for (const c of chunk(rows)) {
        ops.push({ table: "topics", action: "insert", rows: c });
      }
      // updates → edit the user-facing columns only, matched by id. Identity
      // (votes, creator, source) is preserved — we never touch creator_id/source.
      for (const row of queue.updates) {
        const r = row as { id?: string; type?: string; title?: string; description?: string; is_featured?: boolean };
        if (!r.id) continue;
        const values: Record<string, unknown> = {};
        if (r.type !== undefined) values.type = r.type;
        if (r.title !== undefined) values.title = r.title;
        if (r.description !== undefined) values.description = r.description ?? null;
        if (r.is_featured !== undefined) values.is_featured = r.is_featured;
        if (Object.keys(values).length === 0) continue;
        ops.push({ table: "topics", action: "update", values, match: { id: r.id } });
      }
      // deletes → one delete op per id
      for (const id of queue.deletes) {
        ops.push({ table: "topics", action: "delete", match: { id } });
      }
      return ops;
    },
  },
  embedded_media: {
    promptKey: "nomination.embedded_media",
    scope: "nomination",
    table: "podcast_embedded_media",
    // INSERT-only: the (podcast_id,x_handle,asset_url) unique key was dropped in
    // migration 20251217180633, so upsert is impossible. Re-seed idempotency is
    // deferred (see docs/tech-debt.md).
    action: "insert",
    // Allowed: insert, update, delete.
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const ops: WriteOp[] = [];
      // inserts → stamp constants + attribution from ctx; never trust row values
      const approved_at = new Date().toISOString();
      const insertRows = queue.inserts.map((r) => {
        const m = r as {
          url?: string; asset_url?: string; description?: string; order?: number; asset_type?: "media" | "link";
          show_on_podcast?: boolean; show_on_speaker?: boolean; show_on_nomination?: boolean;
        };
        const url = m.url ?? m.asset_url ?? "";
        return {
          podcast_id: ctx.podcast_id,
          ...nomineeIdentity(ctx).fields,
          asset_url: url,
          description: m.description ?? null,
          order: typeof m.order === "number" ? m.order : 0,
          status: "approved",
          // Respect the admin's Type choice; fall back to URL inference.
          asset_type: m.asset_type ?? inferAssetTypeFromUrl(url),
          // Respect the admin's "Feature on" choices (default: nomination only).
          show_on_podcast: m.show_on_podcast ?? false,
          show_on_speaker: m.show_on_speaker ?? false,
          show_on_nomination: m.show_on_nomination ?? true,
          creator_id: ctx.attribution_id,
          approver_id: ctx.attribution_id,
          approved_at,
        };
      });
      for (const c of chunk(insertRows)) {
        ops.push({ table: "podcast_embedded_media", action: "insert", rows: c });
      }
      // updates → editable columns only (never id, podcast_id, x_handle, creator_id)
      for (const row of queue.updates) {
        const r = row as { id?: string; url?: string; asset_url?: string; description?: string; order?: number; status?: string; asset_type?: string; show_on_podcast?: boolean; show_on_speaker?: boolean; show_on_nomination?: boolean };
        if (!r.id) continue;
        const values: Record<string, unknown> = {};
        if (r.url !== undefined) values.asset_url = r.url;
        if (r.asset_url !== undefined) values.asset_url = r.asset_url;
        if (r.description !== undefined) values.description = r.description;
        if (r.order !== undefined) values.order = r.order;
        if (r.status !== undefined) values.status = r.status;
        if (r.asset_type !== undefined) values.asset_type = r.asset_type;
        if (r.show_on_podcast !== undefined) values.show_on_podcast = r.show_on_podcast;
        if (r.show_on_speaker !== undefined) values.show_on_speaker = r.show_on_speaker;
        if (r.show_on_nomination !== undefined) values.show_on_nomination = r.show_on_nomination;
        ops.push({ table: "podcast_embedded_media", action: "update", values, match: { id: r.id } });
      }
      // deletes
      for (const id of queue.deletes) {
        ops.push({ table: "podcast_embedded_media", action: "delete", match: { id } });
      }
      return ops;
    },
  },
  updates: {
    promptKey: "nomination.updates",
    scope: "nomination",
    table: "nomination_updates",
    action: "insert",
    // Allowed: insert, update, delete.
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const ops: WriteOp[] = [];
      // inserts → stamp constants + attribution from ctx
      const insertRows = queue.inserts.map((r) => {
        const u = r as { title?: string; content?: string };
        return {
          podcast_id: ctx.podcast_id,
          ...nomineeIdentity(ctx).fields,
          title: u.title ? u.title : null,
          content: u.content ?? "",
          author_id: ctx.attribution_id, // always from ctx
        };
      });
      for (const c of chunk(insertRows)) {
        ops.push({ table: "nomination_updates", action: "insert", rows: c });
      }
      // updates → editable columns only (title, content); author_id stamped from ctx
      for (const row of queue.updates) {
        const r = row as { id?: string; title?: string; content?: string };
        if (!r.id) continue;
        const values: Record<string, unknown> = {};
        if (r.title !== undefined) values.title = r.title ? r.title : null;
        if (r.content !== undefined) values.content = r.content;
        // Re-stamp author_id from ctx on update (treat as constant)
        values.author_id = ctx.attribution_id;
        ops.push({ table: "nomination_updates", action: "update", values, match: { id: r.id } });
      }
      // deletes
      for (const id of queue.deletes) {
        ops.push({ table: "nomination_updates", action: "delete", match: { id } });
      }
      return ops;
    },
  },
  catalysts: {
    promptKey: "nomination.catalysts",
    scope: "nomination",
    table: "nomination_catalysts",
    action: "upsert",
    // Allowed: insert, upsert, delete (NOT bare update — edited rows map to upsert
    // on (podcast_id,nominee,name) so the conflict key resolves them correctly).
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const ops: WriteOp[] = [];
      const identity = nomineeIdentity(ctx);
      // inserts → stamp constants + attribution from ctx
      // No dropping of incomplete rows here — invalid rows are caught earlier by
      // the review-section zod gate (block save + highlight), never silently
      // discarded. By the time we build ops, rows are valid.
      const insertRows = queue.inserts.map((r, idx) => {
        const c = r as { name?: string; comment?: string; descriptor?: string; social_url?: string; image_url?: string; display_order?: number; catalyst_profile_id?: string | null };
        return {
          podcast_id: ctx.podcast_id,
          ...identity.fields,
          name: (c.name ?? "").trim(),
          comment: c.comment ?? null,
          descriptor: c.descriptor ? c.descriptor : null,
          social_url: c.social_url ? c.social_url : null,
          image_url: c.image_url ? c.image_url : null,
          display_order: typeof c.display_order === "number" ? c.display_order : idx,
          created_by: ctx.attribution_id, // always from ctx
          // Set by ops-runner's resolution; null for a row the admin typed by hand.
          catalyst_profile_id: c.catalyst_profile_id ?? null,
        };
      });
      // UPSERT (not bare insert) on the (podcast_id,nominee,name) unique key:
      // new rows whose name collides with an existing catalyst — e.g. re-seeding a
      // nomination that already has catalysts — would otherwise fail with a unique
      // violation ("1 operation(s) failed"). Upsert makes the seed-review save
      // idempotent. (Renames still go through
      // the update-by-id branch below, so this never orphans a renamed row.)
      // The profile-keyed constraint (20260724010000) is the target whenever we
      // have a profile id — the handle-keyed one can't match an X-less nominee.
      for (const c of chunk(insertRows)) {
        ops.push({
          table: "nomination_catalysts",
          action: "upsert",
          rows: c,
          onConflict: `podcast_id,${identity.conflictColumn},name`,
        });
      }
      // updates → matched by id; attribution always from ctx
      for (const row of queue.updates) {
        const r = row as { id?: string; name?: string; comment?: string; descriptor?: string; social_url?: string; image_url?: string };
        // Edit existing rows by ID (not upsert-on-name): upsert-by-name orphaned
        // the old row whenever the admin RENAMED a catalyst — leaving a duplicate
        // and making the rename look like it didn't apply. Update-by-id renames
        // in place. New rows (no id) are inserts, handled above.
        if (!r.id) continue;
        const values: Record<string, unknown> = {};
        if (r.name !== undefined) values.name = r.name;
        if (r.comment !== undefined) values.comment = r.comment ?? null;
        if (r.descriptor !== undefined) values.descriptor = r.descriptor ? r.descriptor : null;
        if (r.social_url !== undefined) values.social_url = r.social_url ? r.social_url : null;
        if (r.image_url !== undefined) values.image_url = r.image_url ? r.image_url : null;
        if (Object.keys(values).length === 0) continue;
        ops.push({ table: "nomination_catalysts", action: "update", values, match: { id: r.id } });
      }
      // deletes
      for (const id of queue.deletes) {
        ops.push({ table: "nomination_catalysts", action: "delete", match: { id } });
      }
      return ops;
    },
  },
};

// ─── Podcast surface ──────────────────────────────────────────────────────
// All three podcast sections are SINGLE-ROW UPDATEs of the podcasts table,
// matched by id. They share one buildWriteOps shape: take the (single) edited
// row — from queue.updates (manage flow: a loaded row with no id) or
// queue.inserts (seed flow: a freshly generated row) — sanitise its values, and
// emit one `update` op on `podcasts` matched by `ctx.podcast_id`. No nominee,
// no attribution column.

/**
 * Map review rows ({slug, name?, reason?}) to the stored page_config.similar_pods
 * shape ({slug, name?, description?}); drops soft-deleted + empty-slug rows.
 */
type SimilarPodOut = { slug: string; name?: string; description?: string; image_url?: string; host?: string };
function mapSimilarPods(raw: unknown): SimilarPodOut[] {
  if (!Array.isArray(raw)) return [];
  const out: SimilarPodOut[] = [];
  for (const item of raw) {
    if (item && typeof item === "object" && (item as { _deleted?: boolean })._deleted) continue;
    const o = item as { slug?: unknown; name?: unknown; reason?: unknown; description?: unknown; image_url?: unknown; host?: unknown };
    const slug = (typeof o.slug === "string" ? o.slug : "").trim();
    if (!slug) continue;
    const name = typeof o.name === "string" && o.name.trim() ? o.name : undefined;
    // Review edits `reason`; fall back to a pre-existing `description`.
    const blurb =
      (typeof o.reason === "string" && o.reason.trim() ? o.reason : undefined) ??
      (typeof o.description === "string" && o.description.trim() ? o.description : undefined);
    // Round-trip the page-rendered fields the review doesn't edit (avoid blanking
    // image_url/host on save — the array is overwritten wholesale).
    const image_url = typeof o.image_url === "string" && o.image_url.trim() ? o.image_url : undefined;
    const host = typeof o.host === "string" && o.host.trim() ? o.host : undefined;
    out.push({
      slug,
      ...(name ? { name } : {}),
      ...(blurb ? { description: blurb } : {}),
      ...(image_url ? { image_url } : {}),
      ...(host ? { host } : {}),
    });
    if (out.length >= 20) break;
  }
  return out;
}

/**
 * Keep only valid social links (drops bad urls / soft-deleted). Preserves the
 * optional `platform` / `custom_icon_url` pass-through fields (a custom uploaded
 * icon) so an edit never drops them — the column is overwritten wholesale.
 */
type SocialLinkOut = { name: string; url: string; platform?: string; custom_icon_url?: string };
function cleanSocialLinks(raw: unknown): SocialLinkOut[] {
  if (!Array.isArray(raw)) return [];
  const out: SocialLinkOut[] = [];
  for (const item of raw) {
    if (item && typeof item === "object" && (item as { _deleted?: boolean })._deleted) continue;
    const parsed = PodcastSocialLinkSchema.safeParse(item);
    if (parsed.success) {
      const d = parsed.data;
      out.push({
        name: d.name,
        url: d.url,
        ...(d.platform ? { platform: d.platform } : {}),
        ...(d.custom_icon_url ? { custom_icon_url: d.custom_icon_url } : {}),
      });
    }
    if (out.length >= 10) break;
  }
  return out;
}

/**
 * Build a single-row podcasts UPDATE op from the section's edited draft. `pick`
 * extracts the sanitised, allowlisted column values from the winning row.
 */
/**
 * Normalize episode-taxonomy items into `{ id, categories, tags }` update rows.
 *
 * Used by episode_taxonomy's buildWriteOps. Accepts the review row's `episode_id`
 * or an `id`.
 *
 * A returned id is written only if it is a UUID: `episodes.id` is a match column, so an
 * id the model invented must never reach the DB as a `match`. Duplicates keep the first
 * mention — the model restating an episode is not a reason to fail the batch.
 */
function dedupeEpisodeTaxonomyRows(
  items: Array<{ episode_id?: unknown; id?: unknown; categories?: unknown; tags?: unknown }>,
): Record<string, unknown>[] {
  const seen = new Set<string>();
  const rows: Record<string, unknown>[] = [];
  for (const item of items) {
    const raw = item.episode_id ?? item.id;
    const id = typeof raw === "string" ? raw.trim() : "";
    if (!EPISODE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    rows.push({ id, ...sanitizeTopicTaxonomy(item) });
  }
  return rows;
}

const EPISODE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function podcastUpdateWriteOps(
  queue: OpsQueue<Record<string, unknown>>,
  ctx: SeedWriteCtx,
  pick: (row: Record<string, unknown>) => Record<string, unknown>,
): WriteOp[] {
  const rows = [...queue.updates, ...queue.inserts];
  if (rows.length === 0) return [];
  // Single-item section: the last edited copy wins.
  const values = pick(rows[rows.length - 1]);
  if (Object.keys(values).length === 0) return [];
  return [{ table: "podcasts", action: "update", values, match: { id: ctx.podcast_id } }];
}

// Podcast-level embedded media (clips_highlights = media, deep_dives = link).
// Writes podcast_embedded_media with NO nominee (x_handle null) and
// show_on_podcast=true. insert (new) / update (edited by id) / delete (removed).
function podcastMediaSeedSection(assetType: "media" | "link"): Pick<SeedSection, "buildWriteOps"> {
  const stampInsert = (m: { url?: string; asset_url?: string; description?: string; order?: number }, ctx: SeedWriteCtx, idx: number) => {
    const url = m.url ?? m.asset_url ?? "";
    return {
      podcast_id: ctx.podcast_id,
      x_handle: null,
      asset_url: url,
      description: m.description ?? null,
      order: typeof m.order === "number" ? m.order : idx,
      status: "approved",
      asset_type: assetType,
      show_on_podcast: true,
      show_on_speaker: false,
      show_on_nomination: false,
      creator_id: ctx.attribution_id,
      approver_id: ctx.attribution_id,
      approved_at: new Date().toISOString(),
    };
  };
  return {
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const ops: WriteOp[] = [];
      const insertRows = queue.inserts
        .map((r, idx) => stampInsert(r as { url?: string; description?: string; order?: number }, ctx, idx))
        .filter((r) => (r.asset_url ?? "").toString().trim().length > 0);
      for (const c of chunk(insertRows)) {
        ops.push({ table: "podcast_embedded_media", action: "insert", rows: c });
      }
      for (const row of queue.updates) {
        const r = row as { id?: string; url?: string; asset_url?: string; description?: string; order?: number };
        if (!r.id) continue;
        const values: Record<string, unknown> = {};
        if (r.url !== undefined) values.asset_url = r.url;
        if (r.asset_url !== undefined) values.asset_url = r.asset_url;
        if (r.description !== undefined) values.description = r.description ?? null;
        if (r.order !== undefined) values.order = r.order;
        if (Object.keys(values).length === 0) continue;
        ops.push({ table: "podcast_embedded_media", action: "update", values, match: { id: r.id } });
      }
      for (const id of queue.deletes) {
        ops.push({ table: "podcast_embedded_media", action: "delete", match: { id } });
      }
      return ops;
    },
  };
}

/**
 * `featured_episode`: the show's featured set and its breakdowns, as one single-item row
 * (`{ episodes, breakdowns }`), so a save states the FINAL set rather than a diff. This
 * is the one place the featured flag is written, and so where the per-podcast cap is
 * enforced (MAX_FEATURED_EPISODES_PER_PODCAST) — the API layer, not the database.
 *
 * Clear the show's flag, then set it on each pick, then replace each edited breakdown
 * of a pick: one job, whose ops ops-runner runs in order. The pick's match carries
 * podcast_id too, so an id from another show matches nothing.
 */
function featuredEpisodeWriteOps(queue: OpsQueue<Record<string, unknown>>, ctx: SeedWriteCtx): WriteOp[] {
  const rows = [...queue.updates, ...queue.inserts];
  if (rows.length === 0) return [];
  const parsed = FeaturedEpisodeRowSchema.safeParse(rows[rows.length - 1]);
  if (!parsed.success) {
    const inBreakdown = parsed.error.issues.some((i) => i.path[0] === "breakdowns");
    throw inBreakdown
      ? new AppError("featured_breakdown_invalid")
      : new AppError("featured_episode_invalid");
  }
  const ids = Array.from(new Set(parsed.data.episodes.map((e) => e.id)));
  if (ids.length > MAX_FEATURED_EPISODES_PER_PODCAST) {
    throw new AppError("featured_episode_limit_exceeded", { details: { max: MAX_FEATURED_EPISODES_PER_PODCAST } });
  }
  return [
    { table: "episodes", action: "update", values: { is_featured_on_pod: false }, match: { podcast_id: ctx.podcast_id } },
    ...ids.map(
      (id): WriteOp => ({ table: "episodes", action: "update", values: { is_featured_on_pod: true }, match: { id, podcast_id: ctx.podcast_id } }),
    ),
    // A breakdown of an episode no longer featured is left alone.
    ...parsed.data.breakdowns.filter((row) => ids.includes(row.id)).flatMap((row) => breakdownWriteOps(row, ctx)),
  ];
}

/**
 * An edited breakdown REPLACES that episode's breakdown — summary, takeaways, chapters,
 * claims — the way the worker's own breakdown job writes it (delete, then insert in order).
 */
function breakdownWriteOps(row: FeaturedBreakdownRow, ctx: SeedWriteCtx): WriteOp[] {
  const ops: WriteOp[] = [];
  const episode_id = row.id;
  const summary = row.ai_summary.trim();
  ops.push({ table: "episodes", action: "update", values: { ai_summary: summary || null }, match: { id: episode_id, podcast_id: ctx.podcast_id } });

  ops.push({ table: "episode_takeaways", action: "delete", match: { episode_id } });
  if (row.takeaways.length > 0) {
    ops.push({
      table: "episode_takeaways",
      action: "insert",
      rows: row.takeaways.map((t, position) => ({ episode_id, text: t.text.trim(), tags: t.tags, start_ms: t.start_ms, position })),
    });
  }
  ops.push({ table: "episode_chapters", action: "delete", match: { episode_id } });
  if (row.chapters.length > 0) {
    // Chapters are a timeline: an added chapter lands in time order, wherever it was typed.
    const chapters = [...row.chapters].sort((a, b) => a.start_ms - b.start_ms);
    ops.push({
      table: "episode_chapters",
      action: "insert",
      rows: chapters.map((c, position) => ({ episode_id, title: c.title.trim(), start_ms: c.start_ms, position })),
    });
  }
  ops.push({ table: "episode_claims", action: "delete", match: { episode_id } });
  if (row.claims.length > 0) {
    ops.push({
      table: "episode_claims",
      action: "insert",
      rows: row.claims.map((c, position) => ({
        episode_id,
        claim: c.claim.trim(),
        verdict: c.verdict,
        explanation: c.explanation.trim(),
        source_name: c.source_name?.trim() || null,
        source_url: c.source_url?.trim() || null,
        start_ms: c.start_ms,
        position,
        model: c.model,
      })),
    });
  }
  return ops;
}

const PODCAST_SEED_SECTIONS: Record<string, SeedSection> = {
  // The podcast page's Featured Episode: the admin picks it (episodes.is_featured_on_pod)
  // and edits its worker-generated breakdown, in one section. No promptKey: the
  // breakdown is generated by the episode worker (episode_jobs), not by an ops-runner
  // prompt.
  featured_episode: {
    scope: "podcast",
    table: "episodes",
    action: "update",
    buildWriteOps: featuredEpisodeWriteOps,
  },
  // Manage-only page-layout card. No promptKey (not generatable). items[0] holds
  // the full layout slice of page_config; save = ONE shallow-merge of the
  // layout's top-level keys (other page_config keys — similar_pods,
  // featured_episode_*, spotlight_data — are untouched).
  page_layout: {
    scope: "podcast",
    table: "podcasts",
    action: "update",
    writesPageConfig: true,
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const rows = [...queue.updates, ...queue.inserts];
      if (rows.length === 0) return [];
      const r = rows[rows.length - 1] as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      if (typeof r.hidden === "boolean") patch.hidden = r.hidden;
      if (Array.isArray(r.sections)) {
        patch.sections = (r.sections as { id?: unknown; visible?: unknown; order?: unknown; title?: unknown; subtitle?: unknown }[])
          .filter((s) => typeof s.id === "string")
          .map((s) => ({
            id: s.id,
            visible: s.visible !== false,
            order: typeof s.order === "number" ? s.order : 0,
            // Persist heading overrides; omit blanks so the page falls back to defaults.
            ...(typeof s.title === "string" && s.title.trim() ? { title: s.title.trim() } : {}),
            ...(typeof s.subtitle === "string" && s.subtitle.trim() ? { subtitle: s.subtitle.trim() } : {}),
          }));
      }
      // hero is replaced wholesale by the shallow merge — items[0].hero carries the
      // FULL loaded hero with edits applied, so unmanaged hero keys are preserved.
      if (r.hero && typeof r.hero === "object") patch.hero = r.hero;
      // A show with no pledging switch of its own follows the global default
      // (`pledge_enabled_by_default`). The Manage card loads it as `false`, so writing
      // that back on every save would switch the show off under a default of on. An
      // unset switch is written only when the admin actually changed it. A row with no
      // load record (the Admin Hub's own pledging switch) writes as before.
      const pledgeUnsetAndUntouched =
        r.pledge_enabled_set === false && r.pledge_enabled === r.pledge_enabled_loaded;
      if (typeof r.pledge_enabled === "boolean" && !pledgeUnsetAndUntouched) patch.pledge_enabled = r.pledge_enabled;
      if (typeof r.boost_enabled === "boolean") patch.boost_enabled = r.boost_enabled;
      if (Object.keys(patch).length === 0) return [];
      return [{ table: "podcasts", action: "merge", patch, match: { id: ctx.podcast_id } }];
    },
  },
  // Podcast-level topics (speaker_x_handle NULL). Distinct section id from the
  // nomination `topics_questions` (SEED_SECTIONS is keyed by bare id).
  podcast_topics_questions: {
    promptKey: "podcast.topics_questions",
    scope: "podcast",
    table: "topics",
    action: "insert",
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const ops: WriteOp[] = [];
      const rows = queue.inserts
        .map((r) => ({
          type: (r as { type?: string }).type,
          title: (r as { title?: string }).title,
          description: (r as { description?: string }).description ?? null,
          podcast_id: ctx.podcast_id,
          speaker_x_handle: null,
          creator_id: ctx.attribution_id,
          source: "ai",
          is_featured: (r as { is_featured?: boolean }).is_featured ?? false,
          ...sanitizeTopicTaxonomy(r as { categories?: unknown; tags?: unknown }),
        }))
        .filter((r) => (r.title ?? "").toString().trim().length > 0);
      for (const c of chunk(rows)) {
        ops.push({ table: "topics", action: "insert", rows: c });
      }
      for (const row of queue.updates) {
        const r = row as { id?: string; type?: string; title?: string; description?: string; is_featured?: boolean };
        if (!r.id) continue;
        const values: Record<string, unknown> = {};
        if (r.type !== undefined) values.type = r.type;
        if (r.title !== undefined) values.title = r.title;
        if (r.description !== undefined) values.description = r.description ?? null;
        if (r.is_featured !== undefined) values.is_featured = r.is_featured;
        if (Object.keys(values).length === 0) continue;
        ops.push({ table: "topics", action: "update", values, match: { id: r.id } });
      }
      for (const id of queue.deletes) {
        ops.push({ table: "topics", action: "delete", match: { id } });
      }
      return ops;
    },
  },
  clips_highlights: {
    promptKey: "podcast.clips_highlights",
    scope: "podcast",
    table: "podcast_embedded_media",
    action: "insert",
    ...podcastMediaSeedSection("media"),
  },
  deep_dives: {
    promptKey: "podcast.deep_dives",
    scope: "podcast",
    table: "podcast_embedded_media",
    action: "insert",
    ...podcastMediaSeedSection("link"),
  },
  description: {
    promptKey: "podcast.description",
    scope: "podcast",
    table: "podcasts",
    action: "update",
    buildWriteOps: (queue, ctx) =>
      podcastUpdateWriteOps(queue, ctx, (r) => {
        const v: Record<string, unknown> = {};
        if (r.description !== undefined) v.description = (r.description as string | null) ?? null;
        return v;
      }),
  },
  categories: {
    promptKey: "podcast.categories",
    scope: "podcast",
    table: "podcasts",
    action: "update",
    buildWriteOps: (queue, ctx) =>
      podcastUpdateWriteOps(queue, ctx, (r) => {
        const v: Record<string, unknown> = {};
        if (r.categories !== undefined) v.categories = filterToValidCategorySlugs(Array.isArray(r.categories) ? r.categories : []);
        if (r.tags !== undefined) v.tags = filterToValidTags(Array.isArray(r.tags) ? r.tags : [], TAXONOMY_CAPS.podcast.maxTags);
        return v;
      }),
  },
  episode_taxonomy: {
    promptKey: "podcast.episode_taxonomy",
    scope: "podcast",
    table: "episodes",
    action: "update",
    // The only MULTI-ROW update section: one addressable UPDATE per episode, matched
    // by episodes.id. There are no inserts or deletes to reconcile — the review UI can
    // only edit the taxonomy of episodes the generation returned, and episodes
    // themselves are created by the RSS sync. A row the admin cleared to nothing still
    // writes: emptying an episode's categories is a legitimate edit, not a no-op, so
    // (unlike the single-row podcast sections) an empty `values` must not be skipped.
    buildWriteOps: (queue): WriteOp[] =>
      dedupeEpisodeTaxonomyRows([...queue.updates, ...queue.inserts]).map((row) => {
        const { id, ...values } = row;
        return { table: "episodes", action: "update", values, match: { id } };
      }),
  },
  similar_podcasts: {
    promptKey: "podcast.similar_podcasts",
    scope: "podcast",
    table: "podcasts",
    action: "update",
    writesPageConfig: true,
    // page_config array section — the merge op carries the full array.
    // Single-item: items[0] holds the FULL { similar_pods } list. Save the whole
    // array via a page_config shallow-merge (distinct top-level key → no clobber).
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const rows = [...queue.updates, ...queue.inserts];
      if (rows.length === 0) return [];
      const r = rows[rows.length - 1] as { similar_pods?: unknown };
      if (r.similar_pods === undefined) return [];
      return [
        {
          table: "podcasts",
          action: "merge",
          patch: { similar_pods: mapSimilarPods(r.similar_pods) },
          match: { id: ctx.podcast_id },
        },
      ];
    },
  },
  // The podcast's social links (podcasts.social_links). The section id and prompt key
  // keep their historical `host_and_socials` name (it is the key of the prompt row, the
  // campaign auto-seed and its missing-section check); hosts left this section for
  // `podcast_hosts` below, and any `hosts` a generation still returns are ignored.
  host_and_socials: {
    promptKey: "podcast.host_and_socials",
    scope: "podcast",
    table: "podcasts",
    action: "update",
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const rows = [...queue.updates, ...queue.inserts];
      if (rows.length === 0) return [];
      const r = rows[rows.length - 1] as { social_links?: unknown };
      if (r.social_links === undefined) return [];
      return [
        {
          table: "podcasts",
          action: "update",
          values: { social_links: cleanSocialLinks(r.social_links) },
          match: { id: ctx.podcast_id },
        },
      ];
    },
  },
  // Manage-only (no promptKey): the show's hosts as podcast_hosts rows — links to
  // profiles, in display order (`position`, stamped by the Manage flow's orderField).
  // Ops run in order within a job: removals first, so removing and re-adding the same
  // person in one save never trips the (podcast_id, profile_id) unique key. The
  // podcast id is always the save context's; podcasts.host follows via a DB trigger.
  podcast_hosts: {
    scope: "podcast",
    table: "podcast_hosts",
    action: "insert",
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const ops: WriteOp[] = [];
      for (const id of queue.deletes) {
        ops.push({ table: "podcast_hosts", action: "delete", match: { id } });
      }
      for (const row of queue.updates) {
        const r = row as { id?: string; position?: unknown };
        if (!r.id || typeof r.position !== "number") continue;
        ops.push({ table: "podcast_hosts", action: "update", values: { position: r.position }, match: { id: r.id } });
      }
      const inserts = queue.inserts.flatMap((row) => {
        const r = row as { profile_id?: unknown; position?: unknown };
        if (typeof r.profile_id !== "string" || !r.profile_id) return [];
        return [{ podcast_id: ctx.podcast_id, profile_id: r.profile_id, position: typeof r.position === "number" ? r.position : 0 }];
      });
      for (const c of chunk(inserts)) {
        ops.push({ table: "podcast_hosts", action: "insert", rows: c });
      }
      return ops;
    },
  },
};

Object.assign(SEED_SECTIONS, PODCAST_SEED_SECTIONS);

// ─── Speaker surface ──────────────────────────────────────────────────────
// Bio + socials are SINGLE-ROW UPDATEs of the profiles table matched by
// ctx.profile_id (no nominee attribution column). "What People Are Saying"
// reuses the embedded-media model with show_on_speaker=true, x_handle set to the
// speaker's handle, and podcast_id NULL (speaker media is podcast-agnostic — the
// speaker page queries podcast_embedded_media by x_handle + show_on_speaker).

/**
 * Build a single-row profiles UPDATE op from the section's edited draft. `pick`
 * extracts the sanitised, allowlisted column values from the winning row. Matched
 * by ctx.profile_id (the speaker profile).
 */
function profileUpdateWriteOps(
  queue: OpsQueue<Record<string, unknown>>,
  ctx: SeedWriteCtx,
  pick: (row: Record<string, unknown>) => Record<string, unknown>,
): WriteOp[] {
  const rows = [...queue.updates, ...queue.inserts];
  if (rows.length === 0) return [];
  const values = pick(rows[rows.length - 1]);
  if (Object.keys(values).length === 0) return [];
  return [{ table: "profiles", action: "update", values, match: { id: ctx.profile_id } }];
}

/**
 * Keep only valid profile social links ({name, url}); drops soft-deleted + invalid
 * rows. The column is overwritten wholesale (single-item section), so this is the
 * one place the stored array is sanitised.
 */
function cleanProfileSocialLinks(raw: unknown): { name: string; url: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { name: string; url: string }[] = [];
  for (const item of raw) {
    if (item && typeof item === "object" && (item as { _deleted?: boolean })._deleted) continue;
    const parsed = profileSocialLinkWriteSchema.safeParse(item);
    if (parsed.success) out.push({ name: parsed.data.name, url: parsed.data.url });
    if (out.length >= 12) break;
  }
  return out;
}

// Speaker-level embedded media ("What People Are Saying"). Writes
// podcast_embedded_media with podcast_id NULL, keyed by the speaker's profile id
// (the speaker surface always has one), show_on_speaker=true. insert (new) /
// update (edited by id) / delete (removed).
function speakerMediaWriteOps(queue: OpsQueue<Record<string, unknown>>, ctx: SeedWriteCtx): WriteOp[] {
  const ops: WriteOp[] = [];
  const approved_at = new Date().toISOString();
  const insertRows = queue.inserts
    .map((r) => {
      const m = r as { url?: string; asset_url?: string; description?: string; order?: number; asset_type?: "media" | "link" };
      const url = m.url ?? m.asset_url ?? "";
      return {
        podcast_id: null,
        ...nomineeIdentity(ctx).fields,
        asset_url: url,
        description: m.description ?? null,
        order: typeof m.order === "number" ? m.order : 0,
        status: "approved",
        asset_type: m.asset_type ?? inferAssetTypeFromUrl(url),
        show_on_podcast: false,
        show_on_speaker: true,
        show_on_nomination: false,
        creator_id: ctx.attribution_id,
        approver_id: ctx.attribution_id,
        approved_at,
      };
    })
    .filter((r) => (r.asset_url ?? "").toString().trim().length > 0);
  for (const c of chunk(insertRows)) {
    ops.push({ table: "podcast_embedded_media", action: "insert", rows: c });
  }
  for (const row of queue.updates) {
    const r = row as { id?: string; url?: string; asset_url?: string; description?: string; order?: number; asset_type?: string };
    if (!r.id) continue;
    const values: Record<string, unknown> = {};
    // Row carries either `url` (review UI's field name) or `asset_url` (loaded
    // shape) — never both meaningfully, but prefer `url` deterministically
    // rather than two branches that could silently disagree on which wins.
    const url = r.url ?? r.asset_url;
    if (url !== undefined) values.asset_url = url;
    if (r.description !== undefined) values.description = r.description ?? null;
    if (r.order !== undefined) values.order = r.order;
    if (r.asset_type !== undefined) values.asset_type = r.asset_type;
    if (Object.keys(values).length === 0) continue;
    ops.push({ table: "podcast_embedded_media", action: "update", values, match: { id: r.id } });
  }
  for (const id of queue.deletes) {
    ops.push({ table: "podcast_embedded_media", action: "delete", match: { id } });
  }
  return ops;
}

const SPEAKER_SEED_SECTIONS: Record<string, SeedSection> = {
  speaker_bio: {
    promptKey: "speaker.bio",
    scope: "speaker",
    table: "profiles",
    action: "update",
    buildWriteOps: (queue, ctx) =>
      profileUpdateWriteOps(queue, ctx, (r) => {
        const v: Record<string, unknown> = {};
        if (r.bio !== undefined) v.bio = (r.bio as string | null) ?? null;
        return v;
      }),
  },
  speaker_categories: {
    promptKey: "speaker.categories",
    scope: "speaker",
    table: "profiles",
    action: "update",
    buildWriteOps: (queue, ctx) =>
      profileUpdateWriteOps(queue, ctx, (r) => {
        const v: Record<string, unknown> = {};
        if (r.categories !== undefined) v.categories = filterToValidCategorySlugs(Array.isArray(r.categories) ? r.categories : []);
        if (r.tags !== undefined) v.tags = filterToValidTags(Array.isArray(r.tags) ? r.tags : [], TAXONOMY_CAPS.speaker.maxTags);
        return v;
      }),
  },
  speaker_socials: {
    promptKey: "speaker.socials",
    scope: "speaker",
    table: "profiles",
    action: "update",
    // Single-item section: items[0] holds the FULL { items:[{name,url}] } list.
    buildWriteOps: (queue, ctx) =>
      profileUpdateWriteOps(queue, ctx, (r) => {
        const v: Record<string, unknown> = {};
        // The draft carries the full list under `items` (review rows) or
        // `social_links` (loaded shape); either overwrites the column wholesale.
        const raw = r.items !== undefined ? r.items : r.social_links;
        if (raw !== undefined) v.social_links = cleanProfileSocialLinks(raw);
        return v;
      }),
  },
  // "What People Are Saying" — speaker-visible embedded media (asset_type
  // media/link). Distinct id from nomination `embedded_media` / podcast
  // `clips_highlights` (SEED_SECTIONS is one flat record keyed by bare id).
  speaker_embedded_media: {
    promptKey: "speaker.embedded_media",
    scope: "speaker",
    table: "podcast_embedded_media",
    action: "insert",
    buildWriteOps: (queue, ctx) => speakerMediaWriteOps(queue, ctx),
  },
  // Manage-only page-layout card (no promptKey — not generatable). items[0]
  // holds `{ sections, view_override }`; save = one shallow-merge of
  // profiles.page_config. No hidden/hero/pledge/boost — see docs/tech-debt.md
  // "Speaker page has no whole-page hide toggle". This is also the write path
  // the Admin Hub's Overview "Display" control uses (POST /api/v2/admin/manage,
  // this same section id) — one writer for the field, not two.
  speaker_page_layout: {
    scope: "speaker",
    table: "profiles",
    action: "update",
    writesPageConfig: true,
    buildWriteOps: (queue, ctx): WriteOp[] => {
      const rows = [...queue.updates, ...queue.inserts];
      if (rows.length === 0) return [];
      const r = rows[rows.length - 1] as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      if (Array.isArray(r.sections)) {
        patch.sections = (r.sections as { id?: unknown; visible?: unknown; order?: unknown; title?: unknown; subtitle?: unknown }[])
          .filter((s) => typeof s.id === "string")
          .map((s) => ({
            id: s.id,
            visible: s.visible !== false,
            order: typeof s.order === "number" ? s.order : 0,
            ...(typeof s.title === "string" && s.title.trim() ? { title: s.title.trim() } : {}),
            ...(typeof s.subtitle === "string" && s.subtitle.trim() ? { subtitle: s.subtitle.trim() } : {}),
          }));
      }
      // A controlled tri-state field: whichever save touches it writes ONE of
      // "speaker" | "fan" | null explicitly (never omits the key), so "back to
      // auto" is a real value rather than a state nothing can return to.
      if (r.view_override === "speaker" || r.view_override === "fan") {
        patch.view_override = r.view_override;
      } else if (Object.prototype.hasOwnProperty.call(r, "view_override")) {
        patch.view_override = null;
      }
      if (Object.keys(patch).length === 0) return [];
      return [{ table: "profiles", action: "merge", patch, match: { id: ctx.profile_id } }];
    },
  },
};

Object.assign(SEED_SECTIONS, SPEAKER_SEED_SECTIONS);

export function getSeedSection(sectionId: string): SeedSection | undefined {
  return Object.prototype.hasOwnProperty.call(SEED_SECTIONS, sectionId)
    ? SEED_SECTIONS[sectionId]
    : undefined;
}

/** Synthetic section_id the client uses to submit the bundled page_config save
 *  (all `writesPageConfig` sections → one ops-runner job). Not a real section. */
export const PAGE_CONFIG_BUNDLE_SECTION_ID = "__page_config_bundle";

/** True when a section writes (any part of) podcasts.page_config — the set that
 *  must be bundled into one save job. Single source for client + server. */
export function isPageConfigSection(sectionId: string): boolean {
  return getSeedSection(sectionId)?.writesPageConfig === true;
}
