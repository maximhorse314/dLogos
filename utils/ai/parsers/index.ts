// utils/ai/parsers/index.ts
//
// Parser registry: maps section id → ParserSpec (used by /ai/generate when the
// caller doesn't specify a parser). Section ids match the suffix of the prompt
// key (e.g. nomination.catalysts → 'catalysts').

import type { ParserSpec } from './parseOutput';
import { topicsQuestionsSpec } from './schemas/topicsQuestions';
import { seedCommentsSpec } from './schemas/seedComments';
import { updatesSpec } from './schemas/updates';
import { catalystsSpec } from './schemas/catalysts';
import { embeddedMediaSpec } from './schemas/embeddedMedia';
import { whyThisMattersSpec } from './schemas/whyThisMatters';
import { categoriesSpec } from './schemas/categories';
import { similarPodcastsSpec } from './schemas/similarPodcasts';
import { episodeBreakdownSpec } from './schemas/episodeBreakdown';
import { clipsHighlightsSpec } from './schemas/clipsHighlights';
import { deepDivesSpec } from './schemas/deepDives';

export const PARSER_SPECS: Record<string, ParserSpec> = {
  topics_questions:  topicsQuestionsSpec,
  seed_comments:     seedCommentsSpec,
  updates:           updatesSpec,
  catalysts:         catalystsSpec,
  embedded_media:    embeddedMediaSpec,
  why_this_matters:  whyThisMattersSpec,
  categories:        categoriesSpec,
  similar_podcasts:  similarPodcastsSpec,
  episode_breakdown: episodeBreakdownSpec,
  clips_highlights:  clipsHighlightsSpec,
  deep_dives:        deepDivesSpec,
};

export type ParserSection = keyof typeof PARSER_SPECS;

/** Map a prompt key like "nomination.catalysts" → "catalysts". */
export function inferParserSection(promptKey: string): string {
  const idx = promptKey.indexOf('.');
  return idx === -1 ? promptKey : promptKey.slice(idx + 1);
}

export { parseOutput, type ParserSpec, type ParseResult } from './parseOutput';
export { extractRefusalReason } from './_extractJson';
