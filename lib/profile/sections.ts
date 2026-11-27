// Canonical speaker-page section manifest. The single source the Manage modal's
// Layout card uses to render section visibility + order, and to fill in any
// section missing from a stored page_config.sections list. Scoped to the
// speaker page's real rendered regions (components/profile/KOLProfileView.tsx's
// `SPEAKER_SECTIONS` nav-pill list). `hero` (bio/socials/stats) is NOT in this
// manifest — it's pinned at the top of the page, same as the podcast/nomination
// hero isn't a reorderable section.
//
// Shares its row-building/reset machinery with lib/podcast/sections.ts via
// lib/pageLayout/sectionManifest.ts — see that file for the shared logic.

import { createSectionManifestHelpers, type SectionManifestEntry, type LayoutSection } from "@/lib/pageLayout/sectionManifest";

export type SpeakerSectionId =
  | "activity_chiron"
  | "spin"
  | "topics"
  | "nominations"
  | "swipe"
  | "appearances"
  | "media"
  | "dive-deeper"
  | "activity"
  | "fans"
  | "share";

export type SpeakerSectionManifestEntry = SectionManifestEntry<SpeakerSectionId>;

export const SPEAKER_SECTION_MANIFEST: SpeakerSectionManifestEntry[] = [
  // The page's play modules open it, under the hero: Kairon (the person's live band), then their Spin. Orders
  // below zero keep them leading a layout saved before they existed (saved orders start at 0).
  { id: "activity_chiron", label: "Kairon (live activity)", defaultOrder: -2, defaultVisible: true, noHeading: true },
  { id: "spin", label: "Spin", defaultOrder: -1, defaultVisible: true },
  { id: "topics", label: "Topics", defaultOrder: 0, defaultVisible: true },
  { id: "nominations", label: "Podcasts", defaultOrder: 1, defaultVisible: true },
  // The Swipe deals the same shows one at a time, so it follows the board.
  { id: "swipe", label: "Swipe", defaultOrder: 2, defaultVisible: true },
  // Where the person has been on (the podcast index): after the Swipe, so the Swipe still follows the board.
  // A layout saved before it gets it at this order (a tie with a stored section goes to the manifest's order).
  { id: "appearances", label: "Recent Appearances", defaultOrder: 3, defaultVisible: true },
  { id: "media", label: "Media", defaultOrder: 4, defaultVisible: true },
  { id: "dive-deeper", label: "Dive Deeper", defaultOrder: 5, defaultVisible: true },
  { id: "activity", label: "Activity", defaultOrder: 6, defaultVisible: true },
  { id: "fans", label: "Fans", defaultOrder: 7, defaultVisible: true },
  // Default ON, and last among the manageable regions: the share section
  // closes the page, directly above the (non-manageable) "Find more speakers"
  // block that is pinned at order 999.
  { id: "share", label: "Share", defaultOrder: 8, defaultVisible: true },
];

export type SpeakerLayoutSection = LayoutSection<SpeakerSectionId>;

const helpers = createSectionManifestHelpers(SPEAKER_SECTION_MANIFEST);

export const speakerSectionLabel = helpers.label;
export const speakerSectionHasHeading = helpers.hasHeading;
export const speakerSectionTitleOverride = helpers.sectionTitleOverride;
export const speakerSectionSubtitleOverride = helpers.sectionSubtitleOverride;
export const buildSpeakerLayoutRows = helpers.buildLayoutRows;
export const speakerSectionTitle = helpers.sectionTitle;
export const resetSpeakerSectionOrder = helpers.resetOrder;
export const resetSpeakerSectionVisibility = helpers.resetVisibility;
export const resetSpeakerSectionTitles = helpers.resetTitles;

// ── The section registry (App Router profile page, speaker view) ────────────
//
// Every fact about a speaker-page section, keyed by its PERSISTED page_config
// id (`configKey`, unchanged — no migration). `id` is the canonical id the
// rendered page uses for the DOM id, `#anchor`, `data-section-ref-key` and the
// `?<id>_<param>=` list state. Sections shared with other pages use their
// canonical ids (`voices`, `share`; `community` is the podcast page's Featured
// Fans id), and `aliases` keeps the Pages route's DOM ids (`#media`, `#fans`)
// landing. The Pages route does not read this; the manifest above is still its
// source. The fan view has no page_config: its sections are fixed in code.

export type SpeakerSectionCanonicalId =
  | "kairon"
  | "spin"
  | "swipe"
  | "topics"
  | "nominations"
  | "appearances"
  | "voices"
  | "dive-deeper"
  | "activity"
  | "community"
  | "share";

export interface SpeakerSectionEntry {
  id: SpeakerSectionCanonicalId;
  configKey: SpeakerSectionId;
  /** `SEEDING_SECTIONS.speaker` keys whose content this section renders. */
  seedKeys: readonly string[];
  /** Section-nav pill label; absent → no pill. */
  nav?: string;
  /** The URL state it owns (`?<id>_<param>=`). */
  params?: readonly ("tab" | "page" | "sort")[];
  /** Legacy `#hash` / DOM ids that must still land on it. */
  aliases?: readonly string[];
  /** Implemented once in `app/_shared/sections/<shared>` (same id on every page). */
  shared?: "voices" | "share";
  /** False when the section is configurable but has no public render of its own. */
  rendered: boolean;
}

export const SPEAKER_SECTION_REGISTRY: Record<SpeakerSectionId, SpeakerSectionEntry> = {
  // The play modules (no nav pill, as on the Pages route): Kairon (the person's live band), their Spin and Swipe.
  activity_chiron: { id: "kairon", configKey: "activity_chiron", seedKeys: [], rendered: true },
  spin: { id: "spin", configKey: "spin", seedKeys: [], rendered: true },
  swipe: { id: "swipe", configKey: "swipe", seedKeys: [], rendered: true },
  topics: { id: "topics", configKey: "topics", seedKeys: [], nav: "Topics", rendered: true },
  nominations: { id: "nominations", configKey: "nominations", seedKeys: [], nav: "Podcasts", params: ["page", "sort"], rendered: true },
  // Derived from the podcast index, not seeded: no seed keys, and it renders nothing when there is none.
  appearances: { id: "appearances", configKey: "appearances", seedKeys: [], nav: "Appearances", rendered: true },
  media: {
    id: "voices", configKey: "media", seedKeys: ["embedded_media"], nav: "Media",
    params: ["tab", "page"], aliases: ["media"], shared: "voices", rendered: true,
  },
  // Its links render in the shared Voices section's "Others" tab, as on the
  // podcast page, so there is no second implementation of the same rows.
  "dive-deeper": { id: "dive-deeper", configKey: "dive-deeper", seedKeys: ["embedded_media"], rendered: false },
  activity: { id: "activity", configKey: "activity", seedKeys: [], nav: "Activity", rendered: true },
  fans: { id: "community", configKey: "fans", seedKeys: [], nav: "Fans", aliases: ["fans"], rendered: true },
  share: { id: "share", configKey: "share", seedKeys: [], nav: "Share", shared: "share", rendered: true },
};

export interface ResolvedSpeakerSection {
  entry: SpeakerSectionEntry;
  order: number;
  /** Admin heading overrides (page_config.sections[].title/.subtitle). */
  title?: string;
  subtitle?: string;
}

/**
 * The speaker sections the page renders, in order: `buildSpeakerLayoutRows`
 * (the Pages route's own merge — stored visibility/order, missing manifest
 * sections appended, unknown ids dropped, one row per id) minus hidden and
 * unrendered sections.
 */
export function resolveSpeakerSections(stored: unknown): ResolvedSpeakerSection[] {
  return buildSpeakerLayoutRows(stored)
    .filter((row) => row.visible && SPEAKER_SECTION_REGISTRY[row.id].rendered)
    .map((row) => ({
      entry: SPEAKER_SECTION_REGISTRY[row.id],
      order: row.order,
      ...(row.title ? { title: row.title.trim() } : {}),
      ...(row.subtitle ? { subtitle: row.subtitle.trim() } : {}),
    }));
}
