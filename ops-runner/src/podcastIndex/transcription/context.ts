// ops-runner/src/podcastIndex/transcription/context.ts
// What the transcript job reads: the episode with its podcast, and the
// nominees fans have been voting onto this show (keyterm candidates). The
// app's services/podcastIndex, run through callService.
import { callService } from "@/lib/services/callService";
import { getTranscriptEpisode, topNomineeNames, type TranscriptEpisode } from "@/services/podcastIndex";

export type EpisodeForTranscript = TranscriptEpisode;

export interface TranscriptContextRepo {
  loadEpisode(id: string): Promise<EpisodeForTranscript | null>;
  loadNomineeNames(podcastId: string): Promise<string[]>;
}

export function createTranscriptContextRepo(): TranscriptContextRepo {
  return {
    loadEpisode: async (id) => (await callService(getTranscriptEpisode, { episodeId: id })).data,
    loadNomineeNames: async (podcastId) => (await callService(topNomineeNames, { podcastId })).data,
  };
}
