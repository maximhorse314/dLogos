/**
 * THE SEEDING SERVICE (docs/features/seeding/playbook.md, service map §3.23): seed and manage jobs
 * through ops-runner, the prompt editor's data, the suggest dialog's autoseed, the taxonomy seed
 * requests and the similar-podcasts candidates. Functions take `(db, input)`, return plain data and
 * throw `AppError`; the work they ask of ops-runner on a page view or a vote comes back as a request
 * the caller sends from its `effects`.
 */
export { parseJobIds, pollManageJobs, pollSeedJob, submitGenerate, submitManageSave, type GenerateInput, type JobPoll, type ManageSaveInput } from "./jobs";
export { authorFor, platformProfileId, type ContentQueue, type SaveContext, type SaveJobResult } from "./saves";
export { getPrompt, listPrompts, savePrompt } from "./prompts";
export { PromptPatchSchema, type AdminPromptRow, type PromptUpdateInput } from "./types";
export { autoseedMissing, type AutoseedResult, type AutoseedSuggestion } from "./autoseed";
export {
  missingTaxonomyAfterVote,
  missingTaxonomySection,
  nominationTagsSeedRequest,
  taxonomySeedRequest,
  type SeedingEnsureBody,
  type TaxonomySection,
  type TaxonomySubject,
} from "./taxonomy";
export { candidatePodcasts, formatCandidatePodcasts, listCandidatePodcasts, type CandidatePodcast } from "./candidates";
export { seedingOverview, SEEDING_OVERVIEW_SORTS, SEEDING_OVERVIEW_TYPES, type SeedingOverviewQuery, type SeedingOverviewRow } from "./overview";
export { getSeedPodcast, getSeedProfile, listSeedEpisodes, type SeedEpisodeRow, type SeedPodcastRow, type SeedProfileRow } from "./hydration";
export {
  missingNominationSections,
  missingPodcastSections,
  missingSpeakerSections,
  NOMINATION_SECTION_IDS,
  PODCAST_SECTION_IDS,
  SPEAKER_SECTION_IDS,
} from "./missing";
