// services/seeding/saves.ts
//
// The admin write path's save handlers (Seed's review step and every Manage section, through
// `submitManageSave`). Turns a content-section queue OR a page_config blob into ops-runner
// WriteOp(s) and submits them. Attribution is server-resolved (`authorFor`).

import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { getSeedSection, nomineeIdentity, PAGE_CONFIG_BUNDLE_SECTION_ID } from "@/constants/seedSectionRegistry";
import { submitWrite, type WriteOp } from "@/services/opsRunner/client";
import { PageConfigSchema } from "@/schemas/admin-ops";
import { toHandle } from "@/services/profiles/identity";
import { opsStayInPodcast } from "@/services/podcasts";

export type SaveContext = { podcast_id?: string; x_handle: string; profile_id?: string };

/**
 * What ids a save/generate must carry. Three independent flags, each meaning
 * exactly one thing — replacing the old `requireHandle`/`requireProfileId` pair,
 * where "profile id required" also silently meant "podcast id NOT required" and
 * every caller had to combine them correctly.
 */
export type ContextRequirements = {
  /** Podcast/nomination surfaces write rows scoped to a podcast. */
  podcastId: boolean;
  /** Speaker surface: bio/socials UPDATE the profiles row by id. */
  profileId: boolean;
  /**
   * Nomination surface: the row needs a nominee identity — `profile_id`
   * (preferred; the only one that works for an X-less nominee) OR `x_handle`
   * (the legacy "handle with no profiles row" nominee). At least one, not both:
   * `ResolvedNominee.id` is nullable, so we cannot demand the profile id.
   */
  nominee: boolean;
};

/**
 * Derive a section's context requirements from its `scope`, in ONE place, so no
 * caller has to combine flags. `bundleSectionIds` must be supplied for a
 * page_config BUNDLE save so the bundle reflects its real surface.
 */
export function sectionContextRequirements(
  sectionId: string,
  bundleSectionIds?: string[],
): ContextRequirements {
  const effectiveId = effectiveScopeSectionId(sectionId, bundleSectionIds);
  // A bundle whose real ids weren't supplied: only a podcast bundle can arrive
  // that way (see manage.ts), so treat it as podcast-scoped.
  if (effectiveId === PAGE_CONFIG_BUNDLE_SECTION_ID) {
    return { podcastId: true, profileId: false, nominee: false };
  }
  switch (getSeedSection(effectiveId)?.scope) {
    case "podcast":
      return { podcastId: true, profileId: false, nominee: false };
    case "speaker":
      return { podcastId: false, profileId: true, nominee: false };
    case "nomination":
      return { podcastId: true, profileId: false, nominee: true };
    default:
      // Unknown id — today only the nomination 'page_config' layout/title save,
      // which upserts podcast_nomination_metadata. Nomination-shaped is also the
      // safest default since it demands the most.
      return { podcastId: true, profileId: false, nominee: true };
  }
}

/**
 * Parse and validate the context object shared by both seed.ts and manage.ts.
 * A supplied handle is normalized; an absent one resolves to "" (which is what
 * an X-less nominee sends, and what prompt hydration reads as "no X account").
 */
export function parseSaveContext(
  raw: unknown,
  req?: Partial<ContextRequirements>,
): SaveContext | null {
  const needPodcastId = req?.podcastId ?? true;
  const needProfileId = req?.profileId ?? false;
  const needNominee = req?.nominee ?? false;
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const podcast_id = typeof c.podcast_id === "string" && c.podcast_id.trim() ? c.podcast_id : undefined;
  const profile_id = typeof c.profile_id === "string" && c.profile_id.trim() ? c.profile_id : undefined;
  const rawHandle = typeof c.x_handle === "string" ? c.x_handle : "";
  const x_handle = toHandle(rawHandle) ?? "";
  if (needPodcastId && !podcast_id) return null;
  if (needProfileId && !profile_id) return null;
  if (needNominee && !profile_id && !x_handle) return null;
  return {
    ...(podcast_id ? { podcast_id } : {}),
    ...(profile_id ? { profile_id } : {}),
    x_handle,
  };
}

/**
 * Resolve the section id whose `scope` actually governs a request: for a plain
 * section save that's just `sectionId`; for the page_config BUNDLE synthetic id,
 * it's the scope of whichever real sections are bundled inside it (a bundle is
 * always single-surface — see useSectionSaves.ts — so the first entry's scope
 * speaks for the whole bundle). Falls back to the bundle id itself (unknown
 * scope) when no bundled ids were supplied, matching the pre-bundle-scoping
 * behavior for any caller that doesn't pass them.
 */
function effectiveScopeSectionId(sectionId: string, bundleSectionIds?: string[]): string {
  if (sectionId !== PAGE_CONFIG_BUNDLE_SECTION_ID) return sectionId;
  return bundleSectionIds?.[0] ?? sectionId;
}

export type ContentQueue = {
  inserts: Record<string, unknown>[];
  updates: Record<string, unknown>[];
  deletes: string[];
};

/**
 * Parse and coerce the raw body.queue into a typed ContentQueue with safe array
 * defaults. Returns null if queue is missing or not a plain object.
 */
export function parseContentQueue(raw: unknown): ContentQueue | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const q = raw as Record<string, unknown>;
  return {
    inserts: Array.isArray(q.inserts) ? (q.inserts as Record<string, unknown>[]) : [],
    updates: Array.isArray(q.updates) ? (q.updates as Record<string, unknown>[]) : [],
    deletes: Array.isArray(q.deletes)
      ? (q.deletes as string[]).filter((d) => typeof d === "string")
      : [],
  };
}

export type BundleSectionInput = {
  sectionId: string;
  queue: ContentQueue;
  postAsDlogos: boolean | undefined;
};

/**
 * Parse the `sections` array of a page_config bundle save: `[{ section_id, queue,
 * postAsDlogos }]`. Returns null if missing/empty or any entry is malformed.
 */
export function parseBundleSections(raw: unknown): BundleSectionInput[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: BundleSectionInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    const sectionId = typeof o.section_id === "string" ? o.section_id : "";
    if (!sectionId) return null;
    const queue = parseContentQueue(o.queue);
    if (!queue) return null;
    out.push({
      sectionId,
      queue,
      postAsDlogos: typeof o.postAsDlogos === "boolean" ? o.postAsDlogos : undefined,
    });
  }
  return out;
}

export type SaveJobResult = { jobId: string | null; deduped?: boolean; noop?: boolean };

const DLOGOS_HANDLE = "@dlogosxyz";

/**
 * Whose name a seeded row carries: the @dlogosxyz seeder (the toggle on, or omitted), or the calling
 * admin's own profile (off). Never falls back across the two: a missing profile throws, so a row is
 * never written under the wrong identity.
 */
export async function authorFor(db: Db, input: { postAsDlogos: boolean | undefined; userId: string }): Promise<string> {
  if (input.postAsDlogos !== false) return platformProfileId(db);
  const [row] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.supabaseUserId, input.userId)).limit(1);
  if (!row) throw new Error(`no profile for the admin's user ${input.userId}`);
  return row.id;
}

/**
 * The platform's own profile (@dlogosxyz): the seeder seeded rows carry, the voter of a campaign's
 * first vote, the catalyst research's author. Found by its own X account: its id and slug differ per
 * environment and no config names them. Throws when the environment has none.
 */
export async function platformProfileId(db: Db): Promise<string> {
  const [row] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.xHandle, DLOGOS_HANDLE)).limit(1);
  if (!row) throw new Error("the @dlogosxyz seeder profile is missing");
  return row.id;
}

/**
 * `scopePodcastId` is set for a podcast manager's save (never an admin's): every op must stay inside
 * that podcast or nothing is submitted (`forbidden`, reason "out_of_scope").
 */
async function submitScoped(db: Db, ops: WriteOp[], scopePodcastId: string | undefined) {
  if (scopePodcastId && !(await opsStayInPodcast(db, { ops, podcastId: scopePodcastId }))) {
    throw new AppError("forbidden", { details: { reason: "out_of_scope" } });
  }
  return submitWrite(ops);
}

export async function runContentSaveJob(db: Db, args: {
  sectionId: string;
  queue: ContentQueue;
  context: SaveContext;
  postAsDlogos: boolean | undefined;
  supabaseUserId: string;
  scopePodcastId?: string;
}): Promise<SaveJobResult> {
  const section = getSeedSection(args.sectionId);
  if (!section) throw new AppError("invalid_input", { details: { section_id: args.sectionId } });
  const attribution_id = await authorFor(db, { postAsDlogos: args.postAsDlogos, userId: args.supabaseUserId });
  const ops = section.buildWriteOps(args.queue, { ...args.context, attribution_id });
  if (ops.length === 0) return { jobId: null, noop: true };
  const out = await submitScoped(db, ops, args.scopePodcastId);
  return { jobId: out.jobId, deduped: out.deduped };
}

/**
 * Save several page_config-writing podcast sections (layout card, similar_pods,
 * additional hosts) as ONE ops-runner job. Each section's `buildWriteOps` runs and
 * its ops are concatenated into a single `operations[]`; ops-runner executes a
 * job's ops SEQUENTIALLY, so the multiple read-modify-write `merge`s into the one
 * `podcasts.page_config` column never interleave — no lost-update race, no RPC.
 * (Contrast with submitting each section as its own concurrent job, which raced.)
 */
export async function runPageConfigBundleSaveJob(db: Db, args: {
  sections: { sectionId: string; queue: ContentQueue; postAsDlogos: boolean | undefined }[];
  context: SaveContext;
  supabaseUserId: string;
  scopePodcastId?: string;
}): Promise<SaveJobResult> {
  const ops: WriteOp[] = [];
  for (const s of args.sections) {
    const section = getSeedSection(s.sectionId);
    if (!section?.writesPageConfig) throw new AppError("invalid_input", { details: { section_id: s.sectionId, reason: "not_page_config" } });
    // Attribution is resolved per section (a page_config section can be
    // attributable in principle); today's three are attributable:false so this is
    // a cheap no-op, but keeping it general means a future attributable
    // page_config section just works.
    const attribution_id = await authorFor(db, { postAsDlogos: s.postAsDlogos, userId: args.supabaseUserId });
    ops.push(...section.buildWriteOps(s.queue, { ...args.context, attribution_id }));
  }
  if (ops.length === 0) return { jobId: null, noop: true };
  const out = await submitScoped(db, ops, args.scopePodcastId);
  return { jobId: out.jobId, deduped: out.deduped };
}

export async function runPageConfigSaveJob(args: {
  context: SaveContext;
  pageConfig?: unknown;
  /** Page-heading override. `undefined` = not being changed; `null`/string = set. */
  customTitle?: string | null;
  /** True when the caller intends to write custom_title (so we can set it to null). */
  hasCustomTitle?: boolean;
}): Promise<SaveJobResult> {
  // Upsert only the columns the caller actually changed, on the nominee-identity
  // conflict key (profile-id-keyed when available — the handle-keyed target can
  // never match an X-less nominee). page_config and custom_title are sibling
  // columns on the same row, so a single upsert handles either or both.
  const identity = nomineeIdentity(args.context);
  const row: Record<string, unknown> = {
    podcast_id: args.context.podcast_id,
    ...identity.fields,
  };
  if (args.pageConfig !== undefined) {
    const parsed = PageConfigSchema.safeParse(args.pageConfig);
    if (!parsed.success) throw new AppError("invalid_input", { details: { field: "pageConfig" } });
    row.page_config = parsed.data;
  }
  if (args.hasCustomTitle) {
    const ct = typeof args.customTitle === "string" ? args.customTitle.trim() : "";
    row.custom_title = ct.length ? ct : null;
  }
  const op: WriteOp = {
    table: "podcast_nomination_metadata",
    action: "upsert",
    rows: [row],
    onConflict: `podcast_id,${identity.conflictColumn}`,
  };
  const out = await submitWrite([op]);
  return { jobId: out.jobId, deduped: out.deduped };
}
