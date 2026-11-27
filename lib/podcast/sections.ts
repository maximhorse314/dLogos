import type { SectionId } from "@/interfaces/podcast";
import { createSectionManifestHelpers, type SectionManifestEntry, type LayoutSection } from "@/lib/pageLayout/sectionManifest";
import { DEFAULT_V3_SECTIONS } from "@/lib/podcast/defaults";

// Canonical podcast page-section manifest (V3 order + labels). The single source
// the Manage modal's Layout card uses to render section visibility + order, and
// to fill in any section missing from a stored page_config.sections list.
//
// This is now the single source of truth for the known podcast section ids —
// interfaces/podcast.ts's SECTION_IDS is the same 7-id set (in a different
// declared order); createSectionManifestHelpers derives its "known id" check
// from this manifest, not a second parallel id list.
export type PodcastSectionManifestEntry = SectionManifestEntry<SectionId>;

// defaultOrder/defaultVisible are DERIVED from DEFAULT_V3_SECTIONS (lib/podcast/
// defaults.ts) — the single source of truth for what a podcast page renders when
// page_config is null — instead of a second, hand-maintained set of defaults.
// They had drifted (this manifest previously hardcoded defaultVisible: true for
// every section) so an empty page_config showed every Manage-modal toggle ON
// while the live page actually rendered only guest_suggestions/latest_episodes
// on and the rest off. Deriving from DEFAULT_V3_SECTIONS makes that drift
// impossible going forward.
const V3_DEFAULTS_BY_ID = new Map(DEFAULT_V3_SECTIONS.map((s) => [s.id, s]));
function v3Default(id: SectionId): { order: number; visible: boolean } {
  const d = V3_DEFAULTS_BY_ID.get(id);
  if (!d) throw new Error(`lib/podcast/sections.ts: no DEFAULT_V3_SECTIONS entry for "${id}"`);
  return d;
}

// Array order is the "Reset order" order, so it follows DEFAULT_V3_SECTIONS.
const PODCAST_SECTION_LABELS: { id: SectionId; label: string; noHeading?: boolean }[] = [
  { id: "activity_chiron", label: "Kairon (live activity)", noHeading: true },
  { id: "spin", label: "Spin" },
  { id: "guest_suggestions", label: "Guest Nominations" },
  { id: "swipe", label: "Swipe" },
  { id: "topics_questions", label: "Topics & Questions" },
  { id: "community_highlights", label: "Community Highlights" },
  { id: "spotlight", label: "Featured Episode" },
  { id: "latest_episodes", label: "Latest Episodes" },
  { id: "top_fans", label: "Featured Fans" },
  { id: "dive_deeper", label: "Dive Deeper" },
  { id: "share", label: "Share" },
];

export const PODCAST_SECTION_MANIFEST: PodcastSectionManifestEntry[] = PODCAST_SECTION_LABELS.map((e) => ({
  ...e,
  defaultOrder: v3Default(e.id).order,
  defaultVisible: v3Default(e.id).visible,
}));

export type PodcastLayoutSection = LayoutSection<SectionId>;

const helpers = createSectionManifestHelpers(PODCAST_SECTION_MANIFEST);

export const podcastSectionLabel = helpers.label;
export const podcastSectionHasHeading = helpers.hasHeading;
export const buildPodcastLayoutRows = helpers.buildLayoutRows;
export const podcastSectionTitle = helpers.sectionTitle;
export const podcastSectionSubtitle = helpers.sectionSubtitle;
export const podcastSectionTitleOverride = helpers.sectionTitleOverride;
export const podcastSectionSubtitleOverride = helpers.sectionSubtitleOverride;
export const resetPodcastSectionOrder = helpers.resetOrder;
export const resetPodcastSectionVisibility = helpers.resetVisibility;
export const resetPodcastSectionTitles = helpers.resetTitles;

// ── The section registry (App Router podcast page) ──────────────────────────
//
// Every fact about a podcast page section, keyed by its PERSISTED page_config id
// (`configKey`, unchanged — no migration). `id` is the canonical id the rendered
// page uses for the DOM id, `#anchor`, `data-section-ref-key`, analytics
// `surface` and the `?<id>_<param>=` list state. A section shared with other
// pages uses the SAME canonical id everywhere (`shape`, `voices`, `share` are the
// nomination page's), and `aliases` keeps the DOM ids the Pages route used
// (`#topics`, `#highlights`, …) landing on it. The Pages route does not read
// this; the manifest above is still its source.

export type PodcastSectionCanonicalId =
  | "kairon"
  | "spin"
  | "swipe"
  | "nominations"
  | "shape"
  | "voices"
  | "spotlight"
  | "episodes"
  | "community"
  | "dive-deeper"
  | "share";

export interface PodcastSectionEntry {
  id: PodcastSectionCanonicalId;
  configKey: SectionId;
  /** `SEEDING_SECTIONS.podcast` keys whose content this section renders. */
  seedKeys: readonly string[];
  /** Section-nav pill label; absent → no pill. */
  nav?: string;
  /** The URL state it owns (`?<id>_<param>=`). */
  params?: readonly ("tab" | "page" | "sort" | "count" | "category")[];
  /** Legacy `#hash` / DOM ids that must still land on it. */
  aliases?: readonly string[];
  /** Implemented once in `app/_shared/sections/<shared>` (same id on every page). */
  shared?: "voices" | "shape" | "share";
  /** False when the section is configurable but has no public render. */
  rendered: boolean;
}

export const PODCAST_SECTION_REGISTRY: Record<SectionId, PodcastSectionEntry> = {
  // The play modules (no nav pill, as on the Pages route): Kairon (the live band), the show's Spin and its Swipe.
  activity_chiron: { id: "kairon", configKey: "activity_chiron", seedKeys: [], rendered: true },
  spin: { id: "spin", configKey: "spin", seedKeys: [], rendered: true },
  swipe: { id: "swipe", configKey: "swipe", seedKeys: [], rendered: true },
  guest_suggestions: { id: "nominations", configKey: "guest_suggestions", seedKeys: [], nav: "Guests", params: ["page", "sort", "category"], rendered: true },
  topics_questions: {
    id: "shape", configKey: "topics_questions", seedKeys: ["topics_questions"], nav: "Topics",
    params: ["tab", "count", "sort"], aliases: ["topics"], shared: "shape", rendered: true,
  },
  community_highlights: {
    id: "voices", configKey: "community_highlights", seedKeys: ["clips"], nav: "Highlights",
    params: ["tab", "page"], aliases: ["highlights"], shared: "voices", rendered: true,
  },
  spotlight: { id: "spotlight", configKey: "spotlight", seedKeys: ["featured_episode"], nav: "Featured", rendered: true },
  latest_episodes: {
    id: "episodes", configKey: "latest_episodes", seedKeys: ["latest_episode", "episode_taxonomy"], nav: "Episodes",
    params: ["page"], rendered: true,
  },
  top_fans: { id: "community", configKey: "top_fans", seedKeys: [], nav: "Featured Fans", rendered: true },
  // Public render retired: its links surface in Community Highlights' "Others" tab.
  dive_deeper: { id: "dive-deeper", configKey: "dive_deeper", seedKeys: ["deep_dives"], rendered: false },
  share: { id: "share", configKey: "share", seedKeys: [], nav: "Share", shared: "share", rendered: true },
};

export interface ResolvedPodcastSection {
  entry: PodcastSectionEntry;
  order: number;
  /** Admin heading overrides (page_config.sections[].title/.subtitle). */
  title?: string;
  subtitle?: string;
  /** Rendered only because the caller asked (`alsoRender`): the layout hides it. */
  hiddenByLayout?: true;
}

/**
 * The sections the page renders, in order: `buildPodcastLayoutRows` over the
 * stored `page_config.sections` — the merge the Pages route and the admin
 * Layout card both read (stored visibility and order, missing defaults at their
 * default orders, unknown ids dropped) — with one rule of its own: an id stored
 * twice counts once, first wins (the manifest merge would keep the last). A
 * retired section (no public render) is dropped.
 *
 * `alsoRender` keeps a section the layout hides, at its layout position, marked
 * `hiddenByLayout` — for a section whose content, not the layout, decides whether it
 * shows (the Featured Episode shows whenever the show has an episode).
 */
export function resolvePodcastSections(stored: unknown, { alsoRender = [] }: { alsoRender?: SectionId[] } = {}): ResolvedPodcastSection[] {
  const seen = new Set<string>();
  const firsts = Array.isArray(stored)
    ? stored.filter((raw) => {
        const id = (raw as { id?: unknown } | null)?.id;
        if (typeof id !== "string" || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
    : undefined;
  return buildPodcastLayoutRows(firsts)
    .filter((s) => (s.visible || alsoRender.includes(s.id)) && PODCAST_SECTION_REGISTRY[s.id].rendered)
    .map((s) => ({
      entry: PODCAST_SECTION_REGISTRY[s.id],
      order: s.order,
      ...(s.title ? { title: s.title.trim() } : {}),
      ...(s.subtitle ? { subtitle: s.subtitle.trim() } : {}),
      ...(s.visible ? {} : { hiddenByLayout: true as const }),
    }));
}
