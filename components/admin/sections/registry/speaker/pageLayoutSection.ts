import { defineSection } from '@/components/admin/manage/types';
import {
  SpeakerLayoutReview,
  SpeakerLayoutReviewSchema,
  SpeakerLayoutResetActions,
  type SpeakerLayoutItem,
} from '@/components/admin/ui/shared/SpeakerLayoutReview';
import { buildSpeakerLayoutRows } from '@/lib/profile/sections';
import { parseProfileViewParam } from '@/lib/profile/viewOverride';
import { fetchProfileRow } from './_seedShared';

// MANAGE-ONLY section (no `ai` slot — not generatable). Edits the page_config
// section visibility/order/title for the speaker page's real rendered regions
// (topics/nominations/media/dive-deeper/activity/fans). Saves via the
// speaker_page_layout SeedSection's shallow-merge op. The seed flow excludes it
// (no `ai`); only the Manage modal shows it. Mirrors podcast/pageLayoutSection.ts,
// minus hidden/hero/pledge/boost (see docs/tech-debt.md).
export const pageLayout = defineSection<SpeakerLayoutItem>({
  id: 'speaker_page_layout',
  label: 'Page Layout',
  surface: 'speaker',
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchProfileRow(ctx, accessToken);
      const pc = (p.page_config && typeof p.page_config === 'object' ? p.page_config : {}) as Record<string, unknown>;
      return [{
        sections: buildSpeakerLayoutRows(pc.sections),
        // Always present (the review schema requires it): absent/garbage = auto (null).
        view_override: parseProfileViewParam(pc.view_override),
      }];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: SpeakerLayoutReview,
    rowSchema: SpeakerLayoutReviewSchema,
    singleItem: true,
    FooterActions: SpeakerLayoutResetActions,
  },
});
