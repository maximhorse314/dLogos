// Podcast section registry. One file per section under this directory;
// this barrel assembles them into the ordered list the modal renders.
//
// Every section below runs on the UNIFIED seeding/manage pipeline (SeedingModal /
// ManageModal → /api/v2/admin/seed|manage → ops-runner, via SEED_SECTIONS +
// sectionAdapters). The featured episode replaced the page_config
// `episode_breakdown` scaffold: it is an `episodes` flag now, and its breakdown is
// the episode worker's (featuredEpisodeSection.ts).

import type { ManageSection } from '@/components/admin/manage/types';
import { description } from './description';
import { categories } from './categoriesSection';
import { podcastHosts } from './hostsSection';
import { podcastSocials } from './socialsSection';
import { similarPodcasts } from './similarPodcastsSection';
import { clipsHighlights } from './clipsHighlightsSection';
import { deepDives } from './deepDivesSection';
import { topicsQuestions } from './topicsQuestionsSection';
import { episodeTaxonomy } from './episodeTaxonomySection';
import { pageLayout } from './pageLayoutSection';
import { featuredEpisode } from './featuredEpisodeSection';

export const PODCAST_SECTIONS: ManageSection[] = [
  // Manage-only layout card first (the seed flow filters it out — no `ai`).
  pageLayout,
  description,
  categories,
  podcastHosts,
  podcastSocials,
  similarPodcasts,
  topicsQuestions,
  featuredEpisode,
  episodeTaxonomy,
  clipsHighlights,
  deepDives,
];
