/**
 * Share cards, generated on the server only: stored share images (resolve, which are due, the og
 * chain, the draw itself in `draw/`), a page's custom card images, and its share overrides. Nothing
 * here fires work: handing due draws to the draw route (the one function that carries
 * @napi-rs/canvas) is the caller's side effect (`app/_shared/share/draws.ts`).
 * Design: docs/features/share-cards/architecture.md.
 */
export type { DrawJob, FanRow, ResolvedPage, ResolvedShareImage } from "./types";
export { composerCard, dueDraws, requestShareImages, storedShareImageRequestsByIds, voteShareImageRequests, type ShareImagesInput } from "./request";
export { isDue, locate, resolveFan, resolvePage, shareImageRefByIds } from "./resolve";
export { ogFallback, resolveOgImage, type OgResolution, type OgResolveInput, type ResolvedOgImage } from "./og";
export { drawJobKey } from "./keys";
export {
  deleteCustomTemplateRow,
  findCustomTemplateRow,
  listCustomTemplateRows,
  listNominationShareTemplates,
  setCarouselPositions,
  upsertCustomTemplateRow,
  type CustomTemplateRef,
  type CustomTemplateRow,
  type CustomTemplateValues,
  type NominationShareTemplate,
} from "./customTemplates";
export { readShareOverrides, saveNominationShareOverrides, savePodcastShareOverrides, saveSpeakerShareOverrides } from "./overrides";
