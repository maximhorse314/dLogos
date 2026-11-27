/**
 * THE ADMIN SERVICE (docs/playbooks/services.md §0, service map §3.22): the Admin Hub's own
 * operations, called by the hub's Server Actions (`app/_shared/admin/*Actions.ts`). Each takes
 * `(db, input)` with the verified caller as `actor` (from `guard`'s `auth: "hub"`), checks the
 * per-page grant itself (`requireHubRole`), returns plain data and throws `AppError`.
 * Cards, carousel, share overrides and links compose `services/shareCards` / `services/shareLinks`
 * (P7); a nomination's pledge position reads the pledge engine through its service-role client.
 */
export { ANY_PODCAST, hubRole, managedPodcastId, requireHubRole, resolveActor, type AdminActor, type HubActor, type PodcastTarget } from "./actor";
export { addHubNote, listHubNotes } from "./hub/notes";
export { addHubManager, listHubManagers, removeHubManager } from "./hub/managers";
export { hubEpisodeProcessing, hubFeaturedEpisodes } from "./hub/episodes";
export { hubTopics } from "./hub/topics";
export { hubEmbeddedMedia, hubKeyCatalysts } from "./hub/manageLists";
export { createHubHost, type HubHostProfile } from "./hub/hosts";
export { hubPerson } from "./hub/person";
export { hubPodcast } from "./hub/podcast";
export { hubNominationMetadata, hubNominationUpdates } from "./hub/nomination";
export { hubSeedingStatus, seedingStatus } from "./hub/seeding";
export type { HubNote, HubSeedingSection, HubSeedingStatus } from "./hub/types";
export { hubCounts, hubOverview, type HubCounts } from "./hub/overview";
export { clearHubImage, confirmHubImage, hubCards, prepareHubImage, saveHubCarousel, saveHubShareOverrides, type HubCardsPayload } from "./hub/cards";
export { hubCheckAlias, hubCreateAlias, hubLinks, hubRemoveAlias, hubSetAliasDisabled } from "./hub/links";
export type { HubPledgeParts } from "./hub/pledgeParts";
