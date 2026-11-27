import { asc, count, eq } from "drizzle-orm";
import { episodeTranscriptSegments as seg } from "@/db/schema";
import type { Db } from "@/db/client";

export const TRANSCRIPT_PAGE_SIZE = 500;
/** The highest page a reader may ask for (`page` 0..200). */
export const TRANSCRIPT_MAX_PAGE = 200;

export interface TranscriptSegment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  text: string;
}

export interface TranscriptPage {
  segments: TranscriptSegment[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

const SEGMENT = { idx: seg.idx, start_ms: seg.startMs, end_ms: seg.endMs, speaker: seg.speaker, text: seg.text };

/**
 * One page of an episode's transcript, in segment order, with the segment total: the episode
 * page's "Full transcript" and the partner poll. Two statements on the `(episode_id, idx)` key.
 */
export async function readTranscriptPage(db: Db, { episodeId, page }: { episodeId: string; page: number }): Promise<TranscriptPage> {
  const from = page * TRANSCRIPT_PAGE_SIZE;
  const [segments, totals] = await Promise.all([
    db.select(SEGMENT).from(seg).where(eq(seg.episodeId, episodeId)).orderBy(asc(seg.idx)).limit(TRANSCRIPT_PAGE_SIZE).offset(from),
    db.select({ n: count() }).from(seg).where(eq(seg.episodeId, episodeId)),
  ]);
  const total = Number(totals[0]?.n ?? 0);
  return { segments, total, page, page_size: TRANSCRIPT_PAGE_SIZE, has_more: from + segments.length < total };
}

/** Every segment of an episode in order (the Ask retrieval), read in pages of 1,000. */
export async function readAllSegments(db: Db, episodeId: string): Promise<TranscriptSegment[]> {
  const all: TranscriptSegment[] = [];
  for (let page = 0; ; page++) {
    const rows = await db.select(SEGMENT).from(seg).where(eq(seg.episodeId, episodeId)).orderBy(asc(seg.idx)).limit(1000).offset(page * 1000);
    all.push(...rows);
    if (rows.length < 1000) return all;
  }
}
