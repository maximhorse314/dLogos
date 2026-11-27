import type { Row } from "../store";
import { IDS, seqId } from "./ids";
import { episodes, EPISODE_SLUG } from "./episodes";

// Who spoke on the Carmack JRE episode (the podcast index, P5): Joe Rogan hosting his own show (not an
// appearance) and John Carmack as the guest. Carmack's JRE nomination's first vote is 2026-07-08 and the
// episode came out 2026-07-30, so JRE's leaderboard reads "Appeared · Jul 30" and Carmack's speaker page
// lists it under Recent Appearances. Columns mirror migration 20261028120000.
const EP = episodes.find((e) => e.slug === EPISODE_SLUG)!;

const speaker = (n: number, row: Partial<Row>): Row => ({
  id: seqId(806, n),
  episode_id: EP.id,
  podcast_id: IDS.podcastJre,
  published_at: EP.date_published,
  turns: null,
  first_spoken_ms: null,
  name_source: "transcript",
  resolution: "resolved",
  candidates: null,
  evidence: null,
  descriptor: null,
  identity: null,
  locked: false,
  created_at: "2026-07-30T18:00:00Z",
  updated_at: "2026-07-30T18:00:00Z",
  ...row,
});

export const episodeSpeakers: Row[] = [
  speaker(1, { label: "S0", name: "Joe Rogan", name_norm: "joe rogan", role: "host", speaking_ms: 4_920_000, profile_id: IDS.profRogan, resolution_method: "host_registry", confidence: 0.99 }),
  speaker(2, { label: "S1", name: "John Carmack", name_norm: "john carmack", role: "guest", speaking_ms: 6_180_000, profile_id: IDS.profCarmack, resolution_method: "exact_name", confidence: 0.97 }),
];
