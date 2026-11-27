// Cross-surface registry barrel. A separate file from `manage/types.ts` is
// required here (not just convenient) — every per-surface registry file
// (`registry/{nomination,podcast,speaker}/*.ts`) imports `defineSection` FROM
// `manage/types.ts`, so putting a registry lookup there would be a circular
// import. This barrel is the single canonical `surface → sections` mapping;
// callers that need the FULL registry for a surface (not a filtered subset —
// see `useManageDrafts.ts`'s nomination-only `MANAGE_CONTENT_SECTION_IDS`
// filtering) should use this instead of re-deriving the same ternary.

import type { ManageSection, Surface } from '@/components/admin/manage/types';
import { NOMINATION_SECTIONS } from './nomination';
import { PODCAST_SECTIONS } from './podcast';
import { SPEAKER_SECTIONS } from './speaker';

export const SECTIONS_BY_SURFACE: Record<Surface, ManageSection[]> = {
  podcast: PODCAST_SECTIONS,
  nomination: NOMINATION_SECTIONS,
  speaker: SPEAKER_SECTIONS,
};
