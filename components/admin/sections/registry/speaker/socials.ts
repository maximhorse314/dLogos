import { defineSection } from '@/components/admin/manage/types';
import { SpeakerSocialsReview, type SpeakerSocialsItem } from '@/components/admin/ui/shared/SpeakerSocialsReview';
import { SpeakerSocialsReviewSchema } from '@/schemas/seeding';
import { speakerSeedVars, fetchProfileRow } from './_seedShared';

// New-pipeline speaker section: single-row UPDATE of profiles.social_links
// (stored as a bare [{name,url}] array; wrapped as `{ items }` here to match
// the review UI's single-item convention). Saves via
// SEED_SECTIONS.speaker_socials.buildWriteOps.
export const socials = defineSection<SpeakerSocialsItem>({
  id: 'speaker_socials',
  label: 'Socials',
  surface: 'speaker',
  ai: {
    promptKey: 'speaker.socials',
    variables: speakerSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchProfileRow(ctx, accessToken);
      const items = Array.isArray(p.social_links)
        ? (p.social_links as unknown[])
            .map((s) => s as Partial<{ name: string; url: string }>)
            .map((s, i) => ({
              id: `social-${i}`,
              name: typeof s.name === 'string' ? s.name : '',
              url: typeof s.url === 'string' ? s.url : '',
            }))
        : [];
      return items.length ? [{ items }] : [];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: SpeakerSocialsReview,
    rowSchema: SpeakerSocialsReviewSchema,
    singleItem: true,
  },
});
