// lib/nomination/sections.ts
//
// CANONICAL source for nomination page sections. One ordered entry per page
// section. The layout defaults, the admin Manage modal, and the page render all
// derive from this. Resolves the "scattered section identity" tech-debt.
//
// Key bridge (deferred rename): `id` is the PERSISTED page_config key (legacy
// alias, e.g. "context"); `manageSectionId` is the forward-canonical content id
// (e.g. "why_this_matters") and the suffix of its prompt key
// (`nomination.<manageSectionId>`). A future migration unifies them; until then
// everything routes through this manifest so that rename is a one-file change.

import { PLEDGE_CHARGE_CONDITION_SHORT } from "@/lib/pledging/copy";
import {
  type NominationSectionId,
  type NominationPageSection,
  type NominationPageConfig,
} from "@/schemas/admin-ops";

export type { NominationSectionId, NominationPageSection, NominationPageConfig };

export type NominationSectionManifestEntry = {
  id: NominationSectionId;
  label: string;
  defaultVisible: boolean;
  order: number;
  /** Non-reorderable, pinned to the top of the layout list. */
  pinned?: boolean;
  /** Present in the data shape but hidden from the layout UI (e.g. 'saying'). */
  hiddenFromLayout?: boolean;
  /** Canonical default heading shown as the editable-title placeholder. */
  defaultTitle?: string;
  /** Canonical default subheading shown as the editable-subtitle placeholder. */
  defaultSubtitle?: string;
  /** Registry content section id (→ NOMINATION_SECTIONS) when content-editable. */
  manageSectionId?: string;
};

export const DEFAULT_ACTIVITY_FEED_SPEED = 30;

// Order column mirrors the legacy DEFAULT_NOMINATION_SECTIONS exactly.
export const NOMINATION_SECTION_MANIFEST: NominationSectionManifestEntry[] = [
  { id: "topics_carousel",      label: "Topics carousel",            defaultVisible: false, order: 1,  pinned: true },
  { id: "stats",                label: "Stats card",                 defaultVisible: false, order: 2,  pinned: true },
  { id: "activity_chiron",      label: "Kairon (live activity)",     defaultVisible: true,  order: 3,  pinned: true },
  { id: "hero_speaker_overlay", label: "Host badge on podcast",       defaultVisible: false, order: 4,  pinned: true },
  { id: "context",              label: "Context (Why it matters)",   defaultVisible: true,  order: 5,
    defaultTitle: "The Case for This Conversation", manageSectionId: "why_this_matters" },
  // Directly BELOW the case for the conversation and ABOVE "What People Are Saying"
  // (the `voices` section's default heading), and defaultVisible even though almost no
  // podcast has pledging on.
  //
  // PLACEMENT: the ask comes first. A reader who has just read why the conversation
  // matters is at the point of acting on it, so the money surface sits there rather than
  // eight sections down, below the voices, the catalysts and the topics. It used to sit
  // directly above Supporters on the reasoning that money and votes read as one region;
  // that grouped it with the audience list instead of with the argument.
  //
  // VISIBILITY: the render and the nav pill are both gated on the podcast's
  // `pledge_enabled`, so a default of `false` would mean an admin turning pledging on ALSO
  // has to find and flip a section they cannot see from the pledging config -- one intent,
  // two switches, and the second one invisible. An admin can still hide it deliberately.
  //
  // NOT SEEDABLE, deliberately, and that is why there is no manageSectionId here: every
  // entry in components/admin/seedingTracker/sections.ts is a section whose content is
  // LLM-generated and admin-reviewed. This one renders DB aggregates -- a total, a count, a
  // ranked board -- so there is nothing to generate, no prompt key and no ai_prompts row.
  // docs/features/seeding/playbook.md's Admin Seeding Tracker checklist does not apply to it.
  { id: "pledges",              label: "Pledges",                    defaultVisible: true,  order: 6,
    // TITLE AND SUBTITLE ORIGINATE IN `components/nomination/nominationPledgeCopy.ts`
    // (NOMINATION_PLEDGE_SECTION_COPY.title / .subtitle), which is what the section
    // actually renders. This entry is read by the admin Manage modal alone, and it
    // used to say "Back This Conversation" -- a title no fan has ever seen, so an
    // admin resetting the heading was told the default was something it was not.
    // Restated here rather than imported: the copy module is a component module and
    // this manifest is read by page config, seeding and the layout editor.
    //
    // No default subtitle in the manifest: the section computes its own, because the
    // sentence names the beneficiary and that is per nomination rather than per page
    // type. An admin override still wins over whichever form is rendered.
    defaultTitle: "Pledges to make this episode happen" },
  { id: "voices",               label: "Embedded Media",             defaultVisible: true,  order: 7,
    defaultTitle: "What People Are Saying",
    defaultSubtitle: "Voices already speaking out in support of this conversation.",
    manageSectionId: "embedded_media" },
  { id: "sponsor",              label: "Campaign Made Possible By",  defaultVisible: false, order: 8,
    defaultTitle: "Campaign Made Possible By",
    defaultSubtitle: "Brands standing behind this conversation." },
  { id: "catalysts",            label: "Catalysts",                  defaultVisible: true,  order: 9,
    defaultTitle: "Key Catalysts", manageSectionId: "catalysts" },
  { id: "updates",              label: "Updates",                    defaultVisible: true,  order: 10,
    defaultTitle: "Updates", manageSectionId: "updates" },
  { id: "shape",                label: "Topics and Questions",       defaultVisible: true,  order: 11,
    defaultTitle: "Shape What Gets Discussed",
    defaultSubtitle: "Suggest topics and questions you want covered",
    manageSectionId: "topics_questions" },
  { id: "saying",               label: "What People Are Saying",     defaultVisible: true,  order: 12, hiddenFromLayout: true },
  // No default subtitle in the manifest, same reasoning as `pledges` above:
  // the real sentence names a live count ("N people catalyzing dialogue"),
  // which is per-nomination, not per-page-type. The caller supplies it.
  { id: "supporters",           label: "Supporters",                 defaultVisible: true,  order: 13,
    defaultTitle: "Supporters" },
  { id: "featured_videos",      label: "Featured Videos",            defaultVisible: true,  order: 14,
    defaultTitle: "Featured Videos" },
  { id: "deep_dive",            label: "Deep dive",                  defaultVisible: false, order: 15 },
  { id: "related",              label: "Related nominations",        defaultVisible: true,  order: 16 },
  { id: "share",                label: "Share this nomination",      defaultVisible: false, order: 17,
    defaultTitle: "Share this nomination" },
];

export function getManifestEntry(
  id: NominationSectionId,
): NominationSectionManifestEntry | undefined {
  return NOMINATION_SECTION_MANIFEST.find((e) => e.id === id);
}

export const DEFAULT_NOMINATION_SECTIONS: NominationPageSection[] =
  NOMINATION_SECTION_MANIFEST.map((e) => ({
    id: e.id,
    visible: e.defaultVisible,
    order: e.order,
  }));

export function defaultVisibilityFor(id: NominationSectionId): boolean {
  return getManifestEntry(id)?.defaultVisible ?? false;
}

/**
 * The manifest's default visibility as a flat `{ id: boolean }` map, passed to
 * the nomination page's SSR bundle RPCs as `p_section_defaults`.
 *
 * This is what keeps THIS FILE the single source of truth across the SQL
 * boundary. The RPCs iterate whatever keys arrive here and overlay the
 * nomination `page_config` on top, so no section id or default is ever written
 * in plpgsql and adding one stays a one-line change to the manifest above.
 * (`get_podcast_page_bundle` predates this and hardcodes its own five ids in
 * SQL, free to drift from `DEFAULT_V3_SECTIONS` — see docs/tech-debt.md.)
 */
export const SECTION_VISIBILITY_DEFAULTS: Record<string, boolean> =
  Object.fromEntries(
    NOMINATION_SECTION_MANIFEST.map((e) => [e.id, e.defaultVisible]),
  );

export const SECTION_LABELS = NOMINATION_SECTION_MANIFEST.reduce(
  (acc, e) => {
    acc[e.id] = e.label;
    return acc;
  },
  {} as Record<NominationSectionId, string>,
);

/**
 * Read visibility for a given section id from the persisted page_config.
 * Returns `defaultVisible` when the id is not present (older config rows that
 * predate the section, or rows with no page_config at all).
 *
 * Ported from `components/nomination/isSectionVisible.ts`, which the App
 * Router route does not import (that module pulls in
 * `EditNominationLayoutModal` for its types, a Client Component chain a
 * Server Component has no business importing).
 */
export function isSectionVisible(
  sections: NominationPageSection[] | undefined,
  id: NominationSectionId,
  defaultVisible: boolean,
): boolean {
  if (!sections?.length) return defaultVisible;
  const found = sections.find((s) => s.id === id);
  return found ? found.visible : defaultVisible;
}

/**
 * The admin's saved section order/visibility, with any section added to the
 * manifest SINCE that config was saved spliced in at its default position
 * (immediately before its nearest default-successor that's already present)
 * rather than dumped at the bottom.
 *
 * Ported verbatim from `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`'s
 * `resolvedSections` useMemo — a pure function with no reason to be a hook,
 * and the App Router route needs the identical resolution rule without
 * importing that file's Client Component tree.
 */
export function resolveNominationSections(
  saved: NominationPageSection[] | undefined,
): NominationPageSection[] {
  if (!saved?.length) return DEFAULT_NOMINATION_SECTIONS;

  // A persisted `page_config.sections` can list the same id twice, and until
  // this dedupe it rendered twice: the live nomination page served two
  // `<section id="related">` blocks, 169 duplicate elements (5% of the page's
  // DOM) plus their share of the RSC payload, and — because the canonical id is
  // also the DOM id, the `#hash` anchor, `data-section-ref-key` and the
  // section's list query param (see the note below) — a duplicate id breaks
  // every one of those: `#related` and scroll-to resolve to whichever copy the
  // document happens to hit first. First occurrence wins, so an admin's
  // ordering is preserved.
  const present = new Set<NominationPageSection["id"]>();
  const result: NominationPageSection[] = [];
  for (const section of saved) {
    if (present.has(section.id)) continue;
    present.add(section.id);
    result.push(section);
  }
  const missing = DEFAULT_NOMINATION_SECTIONS.filter((s) => !present.has(s.id));

  for (const m of missing) {
    const defIdx = DEFAULT_NOMINATION_SECTIONS.findIndex((d) => d.id === m.id);
    let insertAt = result.length;
    for (let i = defIdx + 1; i < DEFAULT_NOMINATION_SECTIONS.length; i++) {
      const pos = result.findIndex((r) => r.id === DEFAULT_NOMINATION_SECTIONS[i].id);
      if (pos !== -1) {
        insertAt = pos;
        break;
      }
    }
    result.splice(insertAt, 0, { ...m });
    present.add(m.id);
  }

  return result.map((s, i) => ({ ...s, order: i + 1 }));
}

/**
 * ONE CANONICAL SECTION ID, EVERYWHERE — resolves the tech debt tracked in
 * `docs/tech-debt.md:635`/`:1130`/`:1029` and CLAUDE.md §1's "one source of
 * truth per concept" rule for exactly this pattern.
 *
 * The Pages route carries a SECOND, parallel key space on top of this
 * manifest's persisted `id` — `NAV_SECTION_MAP`'s `navId`, which diverges from
 * it for two sections (`voices`→`media`, `featured_videos`→`videos`) "so they
 * can stay short" — and the DOM `data-section-ref-key` attribute and the `?f=`
 * scroll-to query param both key off THAT navId, not the canonical id. The App
 * Router route does not reproduce that split: `voices` and `featured_videos`
 * are perfectly good anchors and DOM ids as written, and every subsystem that
 * needs a per-section key — the DOM `id`, `data-section-ref-key`, the `#hash`
 * anchor, `sectionRegistry`'s own lookup, a per-section pagination query
 * param, and (once Phase 1.5 wires `captureEvent`) the analytics `surface` —
 * reads it from these two helpers instead of inventing its own.
 */
export function sectionAnchor(id: NominationSectionId): string {
  return id;
}

/**
 * Resolved title/subtitle for a section — the admin's saved override
 * (`page_config.sections[].title`/`.subtitle`) when present, else the
 * manifest's default. Fully resolved server-side before any JSX renders, so
 * there is no client-side swap from default to override to flash.
 */
export function resolvedTitleFor(
  sections: NominationPageSection[] | undefined,
  id: NominationSectionId,
): string | undefined {
  const override = sections?.find((s) => s.id === id)?.title?.trim();
  return override || getManifestEntry(id)?.defaultTitle;
}

export function resolvedSubtitleFor(
  sections: NominationPageSection[] | undefined,
  id: NominationSectionId,
): string | undefined {
  const override = sections?.find((s) => s.id === id)?.subtitle?.trim();
  return override || getManifestEntry(id)?.defaultSubtitle;
}

/** A section-scoped query param name, namespaced off the canonical id —
 *  `sectionQueryParam("catalysts", "page")` → `"catalysts_page"` — so a new
 *  section never needs its own one-off param name invented at the call site. */
export function sectionQueryParam(id: NominationSectionId, sub: "page" | "sort" | "tab"): string {
  return `${id}_${sub}`;
}

// The content (Tier-1) sections, in manifest (page) order, by registry id.
export const MANAGE_CONTENT_SECTION_IDS: string[] = NOMINATION_SECTION_MANIFEST
  .filter((e) => !!e.manageSectionId)
  .map((e) => e.manageSectionId as string);
