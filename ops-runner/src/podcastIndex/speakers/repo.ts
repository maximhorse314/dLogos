// ops-runner/src/podcastIndex/speakers/repo.ts
// Every read speaker resolution needs (spec §6.2 Steps 1 and 3): the app's
// services/podcastIndex functions, run through callService. Reads only; writes
// go through write.ts. Nothing here searches the web or creates a profile.
import { callService } from "@/lib/services/callService";
import {
  findSpeakerProfilesByHandles,
  findSpeakerProfilesByName,
  findSpeakerProfilesBySlugs,
  getSpeakerEpisode,
  listEpisodeSpeakerRows,
  listGlobalAliases,
  listIdentifyStates,
  listNomineeProfiles,
  listPriorSpeakerProfiles,
  listShowAliases,
  listShowHostProfiles,
  listSpeakerProfiles,
  listSpeakerSegments,
  type AliasMatch,
  type ExistingSpeakerRow,
  type IdentifyState,
  type SpeakerEpisode,
} from "@/services/podcastIndex";
import type { SpeakerSegment } from "./labels";
import type { ResolverProfile } from "./profiles";

export type { AliasMatch, ExistingSpeakerRow, IdentifyState, SpeakerEpisode };

export interface SpeakerRepo {
  loadEpisode(id: string): Promise<SpeakerEpisode | null>;
  loadSegments(episodeId: string): Promise<SpeakerSegment[]>;
  loadHosts(podcastId: string): Promise<ResolverProfile[]>;
  loadPriorProfiles(podcastId: string, excludeEpisodeId: string): Promise<ResolverProfile[]>;
  loadNominees(podcastId: string): Promise<ResolverProfile[]>;
  loadShowAliases(podcastId: string): Promise<AliasMatch[]>;
  loadGlobalAliases(aliasNorms: string[]): Promise<AliasMatch[]>;
  loadIdentifyStates(podcastId: string): Promise<IdentifyState[]>;
  loadProfiles(ids: string[]): Promise<ResolverProfile[]>;
  findProfilesByName(names: string[]): Promise<ResolverProfile[]>;
  findProfilesByHandles(handles: string[]): Promise<ResolverProfile[]>;
  findProfilesBySlugs(slugs: string[]): Promise<ResolverProfile[]>;
  loadExistingRows(episodeId: string): Promise<ExistingSpeakerRow[]>;
}

const run = async <I, O>(service: Parameters<typeof callService<I, O>>[0], input: I): Promise<O> => (await callService(service, input)).data;

export function createSpeakerRepo(): SpeakerRepo {
  return {
    loadEpisode: (episodeId) => run(getSpeakerEpisode, { episodeId }),
    loadSegments: (episodeId) => run(listSpeakerSegments, { episodeId }),
    loadHosts: (podcastId) => run(listShowHostProfiles, { podcastId }),
    loadPriorProfiles: (podcastId, excludeEpisodeId) => run(listPriorSpeakerProfiles, { podcastId, excludeEpisodeId }),
    loadNominees: (podcastId) => run(listNomineeProfiles, { podcastId }),
    loadShowAliases: (podcastId) => run(listShowAliases, { podcastId }),
    loadGlobalAliases: (aliasNorms) => run(listGlobalAliases, { aliasNorms }),
    loadIdentifyStates: (podcastId) => run(listIdentifyStates, { podcastId }),
    loadProfiles: (ids) => run(listSpeakerProfiles, { ids }),
    findProfilesByName: (names) => run(findSpeakerProfilesByName, { names }),
    findProfilesByHandles: (handles) => run(findSpeakerProfilesByHandles, { handles }),
    findProfilesBySlugs: (slugs) => run(findSpeakerProfilesBySlugs, { slugs }),
    loadExistingRows: (episodeId) => run(listEpisodeSpeakerRows, { episodeId }),
  };
}
