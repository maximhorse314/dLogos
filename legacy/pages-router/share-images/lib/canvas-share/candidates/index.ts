/**
 * Canvas Share — CANDIDATES (phase 2 of the admin hub, share-card redesign).
 *
 * A throwaway namespace: six delphi-register cards, light + dark, drawn from
 * real counts. Ankit approves candidates on the preview route
 * (`pages/prototypes/share-cards.preview.tsx`); the sweep then moves the winners
 * into the real `draw-*.ts` files and deletes this directory.
 */

export * from "../../../../../lib/share-templates/shared/types";
export * from "../../../../../lib/share-templates/shared/palette";
export * from "../../../../../lib/share-templates/shared/copy";
export * from "../../../../../lib/share-templates/shared/layout";
export * from "../../../../../lib/share-templates/shared/availability";
export type { CandidateImages } from "../../../../../lib/share-templates/shared/images";
export { renderCandidate, drawCandidate, loadCandidateImages, ensureCandidateFonts } from "../../../../../lib/share-templates/render";
export { PROD_SNAPSHOT, PROD_SNAPSHOT_TAKEN_AT } from "../../../../../lib/share-templates/fixtures/prodSnapshot";
