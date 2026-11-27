import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

// Similar-podcasts list for a podcast page.
//
// Each entry references a candidate by slug; the save target resolves the
// slug to a real `podcasts` row before persisting. `name` is optional —
// when present we treat it as a passthrough override (e.g. for entries
// already curated through EditSimilarPodsModal that round-trip through
// this shape).
const Payload = z.object({
  similar_pods: z.array(z.object({
    slug: z.string().trim().min(1),
    name: z.string().trim().min(1).max(200).optional(),
    reason: z.string().trim().min(1).max(500),
  })).min(0).max(10),
});

export const similarPodcastsSpec: ParserSpec = {
  kind: 'object',
  schema: Payload,
  // `transform` flattens the wrapper so the section's drafts are just the
  // similar_pods rows — same shape the review component (a RowListEditor)
  // expects. The save-target re-wraps under `similar_pods` in
  // buildSavePayload below.
  transform: (parsed) =>
    (parsed as { similar_pods: Array<Record<string, unknown>> }).similar_pods,
};
