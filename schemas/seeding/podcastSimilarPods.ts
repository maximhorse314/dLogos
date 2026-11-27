import { z } from "zod";

// One similar-podcast suggestion. `slug` is the dLogos podcast slug; `reason` is
// the short blurb (stored as `description` in page_config.similar_pods).
export const PodcastSimilarPodItemSchema = z.object({
  slug: z.string().min(1),
  name: z.string().optional(),
  reason: z.string().optional(),
});
export type PodcastSimilarPodItem = z.infer<typeof PodcastSimilarPodItemSchema>;

// Output of the podcast "similar podcasts" section. Single-item: the whole list
// lives on `similar_pods` (a page_config array → written via a shallow merge, so
// the COMPLETE array is saved, not a row diff).
export const PodcastSimilarPodsSchema = z.object({
  similar_pods: z.array(PodcastSimilarPodItemSchema).default([]),
});
export type PodcastSimilarPods = z.infer<typeof PodcastSimilarPodsSchema>;

// Review/manage validation: drop soft-deleted rows before validating.
export const PodcastSimilarPodsReviewSchema = z.preprocess((v) => {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as { similar_pods?: unknown };
    if (Array.isArray(o.similar_pods)) {
      return { ...o, similar_pods: o.similar_pods.filter((s) => !(s as { _deleted?: boolean })?._deleted) };
    }
  }
  return v;
}, PodcastSimilarPodsSchema);
