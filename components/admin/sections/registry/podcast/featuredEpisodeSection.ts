import { defineSection, type ModalContext } from '@/components/admin/manage/types';
import {
  FeaturedBreakdownAddActions,
  FeaturedBreakdownGenerateAction,
  FeaturedEpisodeReview,
} from '@/components/admin/ui/shared/FeaturedEpisodeReview';
import {
  FeaturedEpisodeSetup,
  readPicks,
  validateFeaturedEpisodeSetup,
} from '@/components/admin/manage/setups/FeaturedEpisodeSetup';
import { submitSaveQueue, toSeedClientContext } from '@/components/admin/seeding/seedClient';
import { FeaturedEpisodeRowSchema, type FeaturedEpisodeDraft } from '@/schemas/featuredEpisode';
import { fetchFeaturedForEdit, requestBreakdown } from '@/utils/admin/featuredEpisodeApi';

// The podcast page's Featured Episode, one section over one read
// (GET /api/v2/admin/podcasts/[id]/featured-episodes): which episode(s) — the
// `episodes.is_featured_on_pod` flag, with a Generate-breakdown control per pick — and,
// under each pick, its summary, takeaways, chapters and claims, edited in place (the
// breakdown is the episode worker's output). In Seed with AI it is a background job
// (the pick only). Saves through SEED_SECTIONS (buildWriteOps).

const podcastIdOf = (ctx: ModalContext): string => {
  const id = typeof ctx.podcast_id === 'string' ? ctx.podcast_id : '';
  if (!id) throw new Error('podcast_id is required to load the featured episode');
  return id;
};

export const featuredEpisode = defineSection<FeaturedEpisodeDraft>({
  id: 'featured_episode',
  label: 'Featured Episode',
  surface: 'podcast',
  // Opt-in in the seed flow: it needs a pick before Generate can run.
  defaultSelected: false,
  job: {
    SetupComponent: FeaturedEpisodeSetup,
    validateSetup: validateFeaturedEpisodeSetup,
    configureNote:
      'Features the episode on the podcast page and has the episode worker generate its breakdown (summary, takeaways, chapters, fact check). Nothing to review here — edit it later under Manage.',
    start: async (inputs, ctx, { accessToken }) => {
      const picks = readPicks(inputs);
      await submitSaveQueue(
        'featured_episode',
        { inserts: [], updates: [{ episodes: picks }], deletes: [] },
        toSeedClientContext(ctx),
        accessToken,
        false,
      );
      // An episode that already has a breakdown isn't re-run: regenerating repeats the
      // paid transcript pass too (docs/tech-debt.md). Manage offers an explicit Regenerate.
      await Promise.all(picks.filter((p) => !p.has_breakdown).map((p) => requestBreakdown(p.id, accessToken)));
    },
    startedMessage: 'Featured — the breakdown is being generated and will appear on the podcast page when it’s done.',
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const { episodes } = await fetchFeaturedForEdit(podcastIdOf(ctx), accessToken);
      return [
        {
          episodes: episodes.map((e) => ({
            id: e.id,
            title: e.title,
            slug: e.slug,
            date_published: e.date_published,
            has_breakdown: e.has_breakdown,
          })),
          // Local ids ("t0", …) only mark loaded list rows as existing in the editor.
          breakdowns: episodes.map((e) => ({
            id: e.id,
            title: e.title,
            ai_summary: e.ai_summary,
            takeaways: e.takeaways.map((t, i) => ({ ...t, id: `t${i}` })),
            chapters: e.chapters.map((c, i) => ({ ...c, id: `c${i}` })),
            claims: e.claims.map((c, i) => ({ ...c, id: `f${i}` })),
          })),
        },
      ];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: FeaturedEpisodeReview,
    FooterActions: FeaturedBreakdownAddActions,
    FooterRight: FeaturedBreakdownGenerateAction,
    rowSchema: FeaturedEpisodeRowSchema,
    singleItem: true,
  },
});
