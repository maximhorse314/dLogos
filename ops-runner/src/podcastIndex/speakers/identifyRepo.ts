// ops-runner/src/podcastIndex/speakers/identifyRepo.ts
// The identify loop's door to speaker_identify_queue and the episode_speakers
// rows waiting on it: the app's services/podcastIndex functions, run through
// callService. Every write to a row is guarded by `locked = false` there: an
// admin decision is never overwritten by a late identification.
import { callService } from "@/lib/services/callService";
import {
  claimSpeakerIdentification,
  failIdentification,
  finishIdentification,
  getIdentifyContext,
  listIdentifyGroupRows,
  postponeIdentification,
  reapStuckIdentifications,
  retryIdentification,
  updateIdentifiedRow,
  type IdentifyGroupRow,
  type IdentifyItem,
  type IdentifyOutcome,
  type IdentifyRowUpdate,
} from "@/services/podcastIndex";

export type { IdentifyGroupRow, IdentifyItem, IdentifyOutcome, IdentifyRowUpdate };

export interface IdentifyRepo {
  claim(): Promise<IdentifyItem | null>;
  finish(item: IdentifyItem, result: { outcome: IdentifyOutcome; profileId: string | null; identity: unknown }): Promise<void>;
  retry(item: IdentifyItem, error: string, at: Date): Promise<void>;
  /** Back to the queue without spending the attempt (creation off, cap reached). */
  postpone(item: IdentifyItem, at: Date, reason: string): Promise<void>;
  /** Out of attempts: the queue row fails and its rows go back to unmatched for review. */
  fail(item: IdentifyItem, error: string): Promise<void>;
  reapStuck(olderThanMinutes: number): Promise<number>;
  context(item: IdentifyItem): Promise<{ showName: string; episodeTitle: string }>;
  groupRows(podcastId: string, nameNorm: string): Promise<IdentifyGroupRow[]>;
  /** "conflict" when that episode already links the profile to another voice (one profile per episode). */
  updateRow(update: IdentifyRowUpdate): Promise<"ok" | "conflict">;
}

const run = async <I, O>(service: Parameters<typeof callService<I, O>>[0], input: I): Promise<O> => (await callService(service, input)).data;

export function createIdentifyRepo(): IdentifyRepo {
  return {
    claim: () => run(claimSpeakerIdentification, undefined),
    finish: (item, r) => run(finishIdentification, { item, outcome: r.outcome, profileId: r.profileId, identity: r.identity }),
    retry: (item, error, at) => run(retryIdentification, { item, error, at }),
    postpone: (item, at, reason) => run(postponeIdentification, { item, at, reason }),
    fail: (item, error) => run(failIdentification, { item, error }),
    reapStuck: (olderThanMinutes) => run(reapStuckIdentifications, { olderThanMinutes }),
    context: (item) => run(getIdentifyContext, { item }),
    groupRows: (podcastId, nameNorm) => run(listIdentifyGroupRows, { podcastId, nameNorm }),
    updateRow: (update) => run(updateIdentifiedRow, { update }),
  };
}
