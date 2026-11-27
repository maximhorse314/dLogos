import { z } from "zod";

// Write schemas for an episode's breakdown rows — the takeaways, chapters and
// fact-checked claims the worker's breakdown/factcheck jobs generate — as the admin
// Manage flow edits them (the featured-episode breakdown sections). The worker
// writes these tables with its own service-role client; this path is the admin's
// add / edit / delete, one op per row, matched by id.
//
// Strict — each field set matches its section's buildWriteOps. `episode_id` is set
// on insert only (it is not updatable: a row never moves to another episode).

const episodeId = z.string().uuid();
const position = z.number().int().min(0);
const startMs = z.number().int().min(0);

const takeawayRow = z
  .object({
    episode_id: episodeId,
    text: z.string().trim().min(1),
    tags: z.array(z.string()).nullish(),
    position,
    start_ms: startMs.nullish(),
  })
  .strict();

export const episodeTakeawaysInsertSchema = takeawayRow;
export const episodeTakeawaysUpdateSchema = takeawayRow.partial();
export const EPISODE_TAKEAWAY_UPDATABLE_COLUMNS = ["text", "tags", "position", "start_ms"] as const;

const chapterRow = z
  .object({
    episode_id: episodeId,
    title: z.string().trim().min(1),
    start_ms: startMs,
    position,
  })
  .strict();

export const episodeChaptersInsertSchema = chapterRow;
export const episodeChaptersUpdateSchema = chapterRow.partial();
export const EPISODE_CHAPTER_UPDATABLE_COLUMNS = ["title", "start_ms", "position"] as const;

export const EPISODE_CLAIM_VERDICTS = ["verified", "context", "disputed"] as const;

const claimRow = z
  .object({
    episode_id: episodeId,
    claim: z.string().trim().min(1),
    verdict: z.enum(EPISODE_CLAIM_VERDICTS),
    explanation: z.string().trim().min(1),
    source_name: z.string().nullish(),
    source_url: z.string().url().nullish(),
    start_ms: startMs.nullish(),
    position,
    // Who produced the verdict. The worker stamps its model; an admin-written claim
    // is stamped "admin" so the page never credits the model with an editor's words.
    model: z.string().min(1).max(64),
  })
  .strict();

export const episodeClaimsInsertSchema = claimRow;
export const episodeClaimsUpdateSchema = claimRow.partial();
export const EPISODE_CLAIM_UPDATABLE_COLUMNS = [
  "claim",
  "verdict",
  "explanation",
  "source_name",
  "source_url",
  "start_ms",
  "position",
  "model",
] as const;

export type EpisodeTakeawayInsert = z.infer<typeof episodeTakeawaysInsertSchema>;
export type EpisodeChapterInsert = z.infer<typeof episodeChaptersInsertSchema>;
export type EpisodeClaimInsert = z.infer<typeof episodeClaimsInsertSchema>;
