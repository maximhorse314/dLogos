/**
 * Shared transcript-segment loader used by both the breakdown and factcheck
 * jobs. Kept out of breakdownHelpers.ts so those pure helpers stay free of the
 * supabase client (and its env-var validation) for test isolation.
 */
import { supabase } from "../supabase";
import type { Segment } from "./breakdownHelpers";

const PAGE_SIZE = 1_000;

/** Load all transcript segments for an episode, ordered by idx (paginated). */
export async function loadSegments(episodeId: string): Promise<Segment[]> {
  const all: Segment[] = [];
  let page = 0;

  while (true) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("episode_transcript_segments")
      .select("start_ms, end_ms, speaker, text")
      .eq("episode_id", episodeId)
      .order("idx", { ascending: true })
      .range(from, to);

    if (error) throw new Error(`Failed to load segments: ${error.message}`);
    if (!data || data.length === 0) break;

    all.push(...(data as Segment[]));
    if (data.length < PAGE_SIZE) break;
    page++;
  }

  return all;
}
