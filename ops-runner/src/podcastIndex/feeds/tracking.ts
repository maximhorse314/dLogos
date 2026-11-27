// ops-runner/src/podcastIndex/feeds/tracking.ts
// The checker's door to podcast_tracking: the app's services/podcastIndex
// (claimFeedChecks: lease + FOR UPDATE SKIP LOCKED; recordFeedCheck), run
// through callService.
import { callService } from "@/lib/services/callService";
import { claimFeedChecks, recordFeedCheck, type FeedCheckPatch, type TrackingRow } from "@/services/podcastIndex";

export type { FeedCheckPatch, TrackingRow };

export interface TrackingRepo {
  claimDue(limit: number, leaseSeconds: number): Promise<TrackingRow[]>;
  record(podcastId: string, patch: FeedCheckPatch): Promise<void>;
}

export function createTrackingRepo(): TrackingRepo {
  return {
    claimDue: async (limit, leaseSeconds) => (await callService(claimFeedChecks, { limit, leaseSeconds })).data,
    record: async (podcastId, patch) => {
      await callService(recordFeedCheck, { podcastId, patch });
    },
  };
}
