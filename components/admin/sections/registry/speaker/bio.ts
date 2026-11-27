import { defineSection } from '@/components/admin/manage/types';
import { SpeakerBioReview, type SpeakerBioItem } from '@/components/admin/ui/shared/SpeakerBioReview';
import { SpeakerBioSchema } from '@/schemas/seeding';
import { speakerSeedVars, fetchProfileRow } from './_seedShared';

// New-pipeline speaker section: single-row UPDATE of profiles.bio. Saves via
// SEED_SECTIONS.speaker_bio.buildWriteOps (keyed by section id).
export const bio = defineSection<SpeakerBioItem>({
  id: 'speaker_bio',
  label: 'Bio',
  surface: 'speaker',
  ai: {
    promptKey: 'speaker.bio',
    variables: speakerSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchProfileRow(ctx, accessToken);
      const bio = typeof p.bio === 'string' ? p.bio : '';
      return bio.trim() ? [{ bio }] : [];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: SpeakerBioReview,
    rowSchema: SpeakerBioSchema,
    singleItem: true,
  },
});
