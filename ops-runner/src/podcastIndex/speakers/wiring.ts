// ops-runner/src/podcastIndex/speakers/wiring.ts
// Production deps for the speakers job and the identify loop. The database is
// the app's services/podcastIndex through callService (no client here); the web
// search and the profile a pick becomes are the app's services/webPeopleSearch
// (searchWebPeople, then mintPersonFromPick: the one way a web pick becomes a
// person); the LLM calls are ops-runner's structured generation.
import type { PodcastIndexSettings } from "@/schemas/podcast-index";
import { callService } from "@/lib/services/callService";
import { mintPersonFromPick, searchWebPeople } from "@/services/webPeopleSearch";
import { log } from "../../log";
import { generateStructured } from "../../services/structured";
import type { SpeakersJobDeps } from "../jobs/speakersJob";
import { createSpendRepo } from "../spend/repo";
import { createIdentifyRepo } from "./identifyRepo";
import type { IdentifyDeps } from "./identifyLoop";
import type { Generate } from "./llm";
import { planEpisodeSpeakers } from "./plan";
import { createSpeakerRepo } from "./repo";
import { createSpeakerWriter } from "./write";

/** The speakers module's LLM door: generateStructured over the ai_prompts rows. */
export const realGenerate: Generate = async (args) => {
  const out = await generateStructured(args);
  return {
    data: out.data,
    usage: { provider: out.stats.provider, model: out.stats.model ?? null, tokensIn: out.stats.tokens_in, tokensOut: out.stats.tokens_out },
  };
};

export function realSpeakersDeps(getSettings: () => Promise<PodcastIndexSettings>): SpeakersJobDeps {
  const repo = createSpeakerRepo();
  return {
    getSettings,
    plan: (episodeId, settings) =>
      planEpisodeSpeakers({ repo, generate: realGenerate, settings, warn: (message, data) => log.warn(message, data) }, episodeId),
    writer: createSpeakerWriter(),
    spend: createSpendRepo(),
    now: () => new Date(),
  };
}

export function realIdentifyDeps(getSettings: () => Promise<PodcastIndexSettings>): IdentifyDeps {
  return {
    repo: createIdentifyRepo(),
    getSettings,
    async search(query) {
      // A trusted server caller: no per-caller allowance; the platform's daily cap still bounds it.
      const { data } = await callService(searchWebPeople, { query, callerHash: null, callerTier: "external" });
      return { people: data.people, query: data.query, provider: data.provider, searchId: data.search_id || null };
    },
    async create(person, from) {
      if (!from.searchId) throw new Error("identify: the pick has no search to mint from");
      return (await callService(mintPersonFromPick, { searchId: from.searchId, personKey: person.person_key })).data;
    },
    generate: realGenerate,
    spend: createSpendRepo(),
    now: () => new Date(),
  };
}
