import { z } from "zod";
import { EPISODE_CLAIM_VERDICTS } from "./admin-ops/episodeBreakdown";

/**
 * The admin's featured-episode sections (Manage + Seed). One definition, read by the
 * review UI (`rowSchema`: inline errors + the save gate) and by the server's
 * `SEED_SECTIONS.*.buildWriteOps` (which parses the queue with it before writing).
 */

/** One featured episode as the picker holds it. Display fields ride along; only `id` is written. */
export const FeaturedEpisodePickSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  slug: z.string().nullish(),
  date_published: z.string().nullish(),
  transcript_status: z.string().nullish(),
  has_breakdown: z.boolean().optional(),
});


export const FeaturedTakeawaySchema = z.object({
  text: z.string().trim().min(1, "Write the takeaway or remove it."),
  tags: z.array(z.string()),
  start_ms: z.number().int().min(0).nullable(),
});

export const FeaturedChapterSchema = z.object({
  title: z.string().trim().min(1, "Give the chapter a title or remove it."),
  start_ms: z.number().int().min(0, "Set when the chapter starts (m:ss)."),
});

export const FeaturedClaimSchema = z.object({
  claim: z.string().trim().min(1, "Write the claim or remove it."),
  verdict: z.enum(EPISODE_CLAIM_VERDICTS),
  explanation: z.string().trim().min(1, "Explain the verdict."),
  source_name: z.string().nullable(),
  source_url: z.string().url("The source must be a full URL.").nullable(),
  start_ms: z.number().int().min(0).nullable(),
  /** Who produced the verdict — the worker's model, or "admin" for an editor's claim. */
  model: z.string().min(1),
});

/**
 * A nested list as the review's RowListEditor holds it: a removed row stays in the
 * array marked `_deleted` (so it can be restored) until the save, which drops it.
 */
const liveList = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((x) => !(x && typeof x === "object" && (x as { _deleted?: boolean })._deleted)) : v),
    z.array(item),
  );

/**
 * One featured episode's breakdown, keyed by the episode id, holding everything the
 * admin can edit about it. A save replaces the episode's breakdown wholesale (as the
 * worker's own breakdown job does).
 */
export const FeaturedBreakdownRowSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  ai_summary: z.string(),
  takeaways: liveList(FeaturedTakeawaySchema),
  chapters: liveList(FeaturedChapterSchema),
  claims: liveList(FeaturedClaimSchema),
});

/**
 * `featured_episode` is a single-item section: the whole featured set (so a save states
 * the final set) and the picks' breakdowns. The editor marks a breakdown it changed
 * `edited`; only those are validated and written, so a save that only changes the pick
 * never overwrites a breakdown the worker may be writing meanwhile.
 */
export const FeaturedEpisodeRowSchema = z.object({
  episodes: z.array(FeaturedEpisodePickSchema),
  breakdowns: z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((b) => b && typeof b === "object" && (b as { edited?: unknown }).edited === true) : []),
    z.array(FeaturedBreakdownRowSchema),
  ),
});

export type FeaturedEpisodePick = z.infer<typeof FeaturedEpisodePickSchema>;
export type FeaturedEpisodeRow = z.infer<typeof FeaturedEpisodeRowSchema>;
export type FeaturedTakeaway = z.infer<typeof FeaturedTakeawaySchema>;
export type FeaturedChapter = z.infer<typeof FeaturedChapterSchema>;
export type FeaturedClaim = z.infer<typeof FeaturedClaimSchema>;
export type FeaturedBreakdownRow = z.infer<typeof FeaturedBreakdownRowSchema>;
/** A breakdown as the editor holds it: `edited` once the admin changed it. */
export type FeaturedBreakdownDraft = FeaturedBreakdownRow & { edited?: boolean };
/** The `featured_episode` item as the editor holds it (`breakdowns` absent in the seed flow). */
export interface FeaturedEpisodeDraft {
  episodes: FeaturedEpisodePick[];
  breakdowns?: FeaturedBreakdownDraft[];
}
