// components/admin/sections/sectionAdapters.ts
// Bridges the worker's generation output (wrapper objects / single object) and
// the flat review-row arrays the existing review components edit. `resultToRows`
// feeds the review component after generate; `rowsToData` reshapes edited rows
// back into the seed schema the save route validates. Keyed by section_id so
// the review components stay unchanged.

import { makeTempId } from "@/utils/admin/saveTargets/opsQueue";

export interface SectionAdapter {
  resultToRows: (result: unknown) => unknown[];
  rowsToData: (rows: unknown[]) => unknown;
}

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const arrOf = (v: unknown, key: string): unknown[] => {
  const a = asRecord(v)[key];
  return Array.isArray(a) ? a : [];
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// Single-item taxonomy sections: items[0] holds BOTH lists ({ categories, tags }).
// They travel and are reviewed together because one prompt produces them and one
// UPDATE writes them. Shared verbatim by the podcast (`categories`) and speaker
// (`speaker_categories`) surfaces — identical shape, so one object rather than two
// copies that could drift apart.
const TAXONOMY_ADAPTER: SectionAdapter = {
  resultToRows: (result) => {
    const r = asRecord(result);
    return [{
      categories: Array.isArray(r.categories) ? r.categories : [],
      tags: Array.isArray(r.tags) ? r.tags : [],
    }];
  },
  rowsToData: (rows) => {
    const r = asRecord(rows[0]);
    return {
      categories: Array.isArray(r.categories) ? r.categories : [],
      tags: Array.isArray(r.tags) ? r.tags : [],
    };
  },
};

// Mark freshly-generated rows as AI-seeded so the shared RowListEditor renders
// them in the gold "AI drafted" group (not the purple "New (unsaved)" / manual
// group). Flat-list sections get this for free because runAllGenerate stamps the
// top-level rows; nested single-item sections (similar_podcasts, host_and_socials = socials)
// render a SUB-list, so their sub-rows must be stamped here. `_tempId` is a
// review-only marker — the save formatters (mapSimilarPods / cleanHosts /
// cleanSocialLinks) strip it, so it never reaches the persisted JSON.
export const markAiSeeded = (rows: unknown[]): unknown[] =>
  rows.map((r) => {
    if (!r || typeof r !== "object") return r;
    const o = r as { id?: unknown };
    return typeof o.id === "string" ? r : { ...o, _tempId: makeTempId() };
  });

// Inverse of markAiSeeded for the save side: drop soft-deleted sub-rows and strip
// the review-only markers (`_tempId`/`_deleted`) so the persisted payload is clean
// regardless of which save path consumes it. (Mirrors mapSimilarPods/cleanHosts.)
const stripRowMarkers = (rows: unknown[]): unknown[] =>
  rows
    .filter((r) => !(r && typeof r === "object" && (r as { _deleted?: boolean })._deleted))
    .map((r) => {
      if (!r || typeof r !== "object") return r;
      const { _tempId: _t, _deleted: _d, ...rest } = r as Record<string, unknown>;
      void _t;
      void _d;
      return rest;
    });

export const SECTION_ADAPTERS: Record<string, SectionAdapter> = {
  why_this_matters: {
    resultToRows: (result) => [result],
    rowsToData: (rows) => rows[0] ?? {},
  },
  topics_questions: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({
      items: rows
        .map(asRecord)
        .filter((r) => str(r.title).trim().length > 0)
        .map((r) => ({ type: r.type, title: r.title, description: str(r.description) })),
    }),
  },
  embedded_media: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({
      items: rows.map(asRecord).map((r) => ({ url: r.url, description: r.description })),
    }),
  },
  updates: {
    resultToRows: (result) => arrOf(result, "updates"),
    rowsToData: (rows) => ({
      updates: rows.map(asRecord).map((r) => ({ title: str(r.title), content: r.content })),
    }),
  },
  catalysts: {
    resultToRows: (result) => arrOf(result, "catalysts"),
    rowsToData: (rows) => ({
      catalysts: rows
        .map(asRecord)
        .filter((r) => str(r.name).trim().length > 0 && str(r.comment).trim().length > 0)
        .map((r) => ({
          name: r.name,
          comment: r.comment,
          descriptor: str(r.descriptor),
          social_url: str(r.social_url),
          image_url: str(r.image_url),
          x_handle: str(r.x_handle),
          catalyst_profile_id: typeof r.catalyst_profile_id === "string" ? r.catalyst_profile_id : null,
        })),
    }),
  },
  // --- Podcast surface (single-item: the whole payload lives on items[0]) ---
  description: {
    resultToRows: (result) => [{ description: str(asRecord(result).description) }],
    rowsToData: (rows) => ({ description: str(asRecord(rows[0]).description) }),
  },
  categories: TAXONOMY_ADAPTER,
  // Per-episode taxonomy: a flat row array, one row per episode, unlike the
  // single-item TAXONOMY_ADAPTER above. `episode_id` is carried through the review
  // round-trip untouched because it is the write's match key; `title` rides along so
  // the editor can label each row with something a human recognises, and the save
  // formatter drops it (episodes.title belongs to the RSS sync, not to seeding).
  episode_taxonomy: {
    resultToRows: (result) =>
      arrOf(result, "episodes").map((item) => {
        const r = asRecord(item);
        return {
          episode_id: str(r.episode_id),
          title: str(r.title),
          categories: Array.isArray(r.categories) ? r.categories : [],
          tags: Array.isArray(r.tags) ? r.tags : [],
        };
      }),
    rowsToData: (rows) => ({
      episodes: rows.map((row) => {
        const r = asRecord(row);
        return {
          episode_id: str(r.episode_id),
          categories: Array.isArray(r.categories) ? r.categories : [],
          tags: Array.isArray(r.tags) ? r.tags : [],
        };
      }),
    }),
  },
  similar_podcasts: {
    // Single-item wrapper: items[0] holds the full { similar_pods } list. The
    // sub-rows are stamped AI-seeded so they show in the gold group after generate.
    resultToRows: (result) => [{ similar_pods: markAiSeeded(arrOf(result, "similar_pods")) }],
    rowsToData: (rows) => ({ similar_pods: stripRowMarkers(arrOf(asRecord(rows[0]), "similar_pods")) }),
  },
  podcast_topics_questions: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({
      items: rows
        .map(asRecord)
        .filter((r) => str(r.title).trim().length > 0)
        .map((r) => ({ type: r.type, title: r.title, description: str(r.description) })),
    }),
  },
  clips_highlights: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({ items: rows.map(asRecord).map((r) => ({ url: r.url, description: r.description })) }),
  },
  deep_dives: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({ items: rows.map(asRecord).map((r) => ({ url: r.url, description: r.description })) }),
  },
  // Podcast Socials. The prompt may also return `hosts`; they are dropped here — hosts
  // are podcast_hosts links the admin adds by hand (AI host seeding is off).
  host_and_socials: {
    resultToRows: (result) => [{ social_links: markAiSeeded(arrOf(asRecord(result), "social_links")) }],
    rowsToData: (rows) => ({ social_links: stripRowMarkers(arrOf(asRecord(rows[0]), "social_links")) }),
  },
  // --- Speaker surface (ids prefixed `speaker_` — SEED_SECTIONS is one flat
  // record keyed by bare id, so these must not collide with nomination's bare
  // `embedded_media` or any other surface's ids) ---
  speaker_categories: TAXONOMY_ADAPTER,
  // Tags-only surface, but the same adapter: TAXONOMY_ADAPTER always emits a
  // `categories` key, and for a nomination it is simply always [] (the schema rejects
  // anything else), so no separate shape is needed.
  nomination_tags: TAXONOMY_ADAPTER,
  speaker_bio: {
    resultToRows: (result) => [{ bio: str(asRecord(result).bio) }],
    rowsToData: (rows) => ({ bio: str(asRecord(rows[0]).bio) }),
  },
  speaker_socials: {
    // Single-item wrapper: items[0] holds the full { items } list (mirrors
    // similar_podcasts' single-item sub-list stamping).
    resultToRows: (result) => [{ items: markAiSeeded(arrOf(result, "items")) }],
    rowsToData: (rows) => ({ items: stripRowMarkers(arrOf(asRecord(rows[0]), "items")) }),
  },
  speaker_embedded_media: {
    resultToRows: (result) => arrOf(result, "items"),
    rowsToData: (rows) => ({ items: rows.map(asRecord).map((r) => ({ url: r.url, description: r.description })) }),
  },
};

export function getAdapter(sectionId: string): SectionAdapter {
  const adapter = SECTION_ADAPTERS[sectionId];
  if (!adapter) throw new Error(`[sectionAdapters] no adapter for section_id: ${sectionId}`);
  return adapter;
}
