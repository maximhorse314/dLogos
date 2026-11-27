import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcasts, topics } from "@/db/schema";
import { missingTaxonomySection, type SeedingEnsureBody } from "./taxonomy";

/**
 * "This show is missing required content: make some" (the podcast page's suggest dialog). Two
 * halves:
 *   1. READ: the show's existing AI topics, returned as click-to-prefill suggestions.
 *   2. The seed request for whatever is actually missing (podcast-level topics and/or the show's
 *      categories/tags), or null. The caller sends it to ops-runner's `/seeding/ensure` in its
 *      `effects` (`submitSeedingEnsure`, off the response path; ops-runner dedupes). Sections are
 *      named explicitly, so a page view only ever triggers topics + taxonomy.
 *
 * Public by necessity (the dialog is anonymous) yet it leads to LLM spend, so a podcast id that
 * names no row seeds nothing.
 */

export interface AutoseedSuggestion {
  text: string;
  type: "topic" | "question";
}

export interface AutoseedResult {
  suggestions: AutoseedSuggestion[];
  /** Everything checked for was already present. */
  alreadySeeded: boolean;
  /** What to ask ops-runner for, or null when nothing is missing. */
  seed: SeedingEnsureBody | null;
}

const MAX_SUGGESTIONS = 6;

export async function autoseedMissing(db: Db, input: { podcastId: string }): Promise<AutoseedResult> {
  const { podcastId } = input;
  const [existing, [podcast]] = await Promise.all([
    db
      .select({ title: topics.title, type: topics.type })
      .from(topics)
      .where(and(eq(topics.podcastId, podcastId), eq(topics.source, "ai"), isNull(topics.speakerXHandle)))
      .limit(MAX_SUGGESTIONS),
    db.select({ id: podcasts.id, categories: podcasts.categories, tags: podcasts.tags }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1),
  ]);
  const hasTopics = existing.length > 0;
  const suggestions: AutoseedSuggestion[] = existing.map((row) => ({ text: row.title, type: row.type === "question" ? "question" : "topic" }));
  if (!podcast) return { suggestions, alreadySeeded: hasTopics, seed: null };

  const sections: string[] = [];
  if (!hasTopics) sections.push("podcast_topics_questions");
  const taxonomy = missingTaxonomySection({ scope: "podcast", podcastId, categories: podcast.categories, tags: podcast.tags });
  if (taxonomy) sections.push(taxonomy);
  if (sections.length === 0) return { suggestions, alreadySeeded: true, seed: null };
  return { suggestions, alreadySeeded: hasTopics, seed: { scopes: ["podcast"], podcast_id: podcastId, sections } };
}
