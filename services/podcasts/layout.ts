import { eq, sql, type SQL } from "drizzle-orm";
import { podcasts } from "@/db/schema";
import type { IdRef } from "@/db/bundle";
import { PODCAST_SECTION_MANIFEST, PODCAST_SECTION_REGISTRY, type PodcastSectionCanonicalId } from "@/lib/podcast/sections";

/**
 * THE SHOW'S LAYOUT, READ INSIDE A STATEMENT: whether a section shows, by the same rule as
 * `resolvePodcastSections` (`lib/podcast/sections.ts`): the first stored entry for the section's
 * `configKey` decides (`visible` anything but `false` shows it), else the manifest's default. A page
 * bundle keyed by the show's slug reads a section's part only when this is true, so a hidden section is
 * not read (docs/playbooks/services.md §4, rule 3) though the layout is not known before the statement.
 * Parity with the JS rule: `podcastLayout.pglite.ts`.
 */

const pageConfigOf = (podcastId: IdRef) => sql`(select ${podcasts.pageConfig} from ${podcasts} where ${eq(podcasts.id, podcastId)})`;

/** The section is in the show's layout and shown (the JS model's `visible(id)`). */
export function podcastSectionShown(podcastId: IdRef, id: PodcastSectionCanonicalId): SQL<boolean> {
  const entry = Object.values(PODCAST_SECTION_REGISTRY).find((e) => e.id === id);
  const manifest = entry && PODCAST_SECTION_MANIFEST.find((m) => m.id === entry.configKey);
  if (!entry || !manifest || !entry.rendered) return sql<boolean>`false`;
  const config = pageConfigOf(podcastId);
  return sql<boolean>`coalesce((
    select (s.v -> 'visible') is distinct from 'false'::jsonb
    from jsonb_array_elements(case when jsonb_typeof(${config} -> 'sections') = 'array' then ${config} -> 'sections' else '[]'::jsonb end) with ordinality as s(v, i)
    where s.v ->> 'id' = ${entry.configKey} and jsonb_typeof(s.v -> 'id') = 'string'
    order by s.i limit 1), ${manifest.defaultVisible})`;
}

/** A `page_config.hero` switch is exactly JSON `true` (the model's `hero?.show_… === true`). */
export function podcastHeroSwitch(podcastId: IdRef, key: "show_topics_questions" | "show_top_fans"): SQL<boolean> {
  return sql<boolean>`coalesce((${pageConfigOf(podcastId)} -> 'hero' -> ${key}) = 'true'::jsonb, false)`;
}

/**
 * The show's "You Might Also Like" picks' slugs, as a subquery the statement reads: the first ten
 * non-empty slugs of `page_config.similar_pods`, in order (the section's own cut).
 */
export function similarPodSlugs(podcastId: IdRef): SQL {
  const config = pageConfigOf(podcastId);
  return sql`select s.v ->> 'slug' from jsonb_array_elements(case when jsonb_typeof(${config} -> 'similar_pods') = 'array' then ${config} -> 'similar_pods' else '[]'::jsonb end) with ordinality as s(v, i)
    where coalesce(s.v ->> 'slug', '') <> '' order by s.i limit 10`;
}
